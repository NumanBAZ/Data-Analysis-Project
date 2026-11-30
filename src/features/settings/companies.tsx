import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Building2, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { brandAliases, brandKey, companyNames, createBrandResolver, DEFAULT_ALIASES, KNOWN_BRANDS, parentMap } from '@/core/brands'
import type { Settings } from '@/core/types'
import { getSettings, db, saveSettings } from '@/data/db'
import { Badge } from '@/components/ui/badge'
import { BrandBadge } from '@/components/brand-badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const NONE = '__none__'
const tidy = (s: string) => s.trim().replace(/\s+/g, ' ')
const splitNames = (s: string) => [...new Set(s.split(/[,;\n]/).map(tidy).filter(Boolean))]

type Form = { name: string; aliases: string; own: boolean; parent: string }
type Editing = { mode: 'add' } | { mode: 'edit'; name: string; builtin: boolean }

/** Bizim firma listesi ve RP kuralı istisnası birlikte güncellenir */
function setOwn(s: Settings, name: string, own: boolean): Settings {
  const key = brandKey(name)
  const ownBrands = s.ownBrands.filter((b) => brandKey(b) !== key)
  const exclude = s.rule.excludeBrandKeys.filter((k) => k !== key)
  return own
    ? { ...s, ownBrands: [...ownBrands, name], rule: { ...s.rule, excludeBrandKeys: [...exclude, key] } }
    : { ...s, ownBrands, rule: { ...s.rule, excludeBrandKeys: exclude } }
}

export function CompaniesPanel() {
  const settings = useLiveQuery(getSettings)
  const reportCounts = useLiveQuery(async () => {
    const m = new Map<string, number>()
    for (const r of await db.reports.toArray()) m.set(r.brandKey, (m.get(r.brandKey) ?? 0) + 1)
    return m
  })
  const reportBrands = useLiveQuery(async () => [...new Set((await db.reports.toArray()).map((r) => r.brand))])
  const [editing, setEditing] = useState<Editing | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)

  const rows = useMemo(() => {
    if (!settings) return []
    const own = new Set(settings.ownBrands.map(brandKey))
    const parents = parentMap(settings)
    const custom = new Set(settings.companies.map((c) => brandKey(c.name)))
    const names = [...new Set([...companyNames(settings), ...(reportBrands ?? [])])]
    return names
      .map((name) => {
        const key = brandKey(name)
        return {
          name,
          key,
          own: own.has(key),
          parent: parents[key],
          custom: custom.has(key),
          builtin: KNOWN_BRANDS.some((b) => brandKey(b) === key),
          fixedAliases: DEFAULT_ALIASES.filter((a) => brandKey(a.brand) === key).map((a) => a.key),
          aliases: settings.aliases.filter((a) => brandKey(a.brand) === key).map((a) => a.key),
          reports: reportCounts?.get(key) ?? 0,
        }
      })
      // Bizimkiler üstte, sonra ada göre
      .sort((a, b) => Number(b.own) - Number(a.own) || a.name.localeCompare(b.name, 'tr'))
  }, [settings, reportBrands, reportCounts])

  const save = async (s: Settings, msg: string) => {
    await saveSettings(s)
    toast.success(msg)
  }

  const submit = async (form: Form, mode: Editing) => {
    const s = await getSettings()
    const name = tidy(form.name)
    const key = brandKey(name)
    const aliasNames = splitNames(form.aliases)

    if (mode.mode === 'add') {
      if (!key) return toast.error('Firma adı boş olamaz.')
      const hit = createBrandResolver(brandAliases(s))(name)
      if (hit.known) return toast.error(hit.brand === name || brandKey(hit.brand) === key ? `"${hit.brand}" zaten listede.` : `"${name}" zaten ${hit.brand} firmasının satıcı/mağaza adı.`)
    }
    const target = mode.mode === 'add' ? name : mode.name
    const targetKey = brandKey(target)

    // Satıcı adı başka bir firmaya aitse uyar
    const resolve = createBrandResolver(brandAliases(s))
    for (const a of aliasNames) {
      const r = resolve(a)
      if (r.known && brandKey(r.brand) !== targetKey) return toast.error(`"${a}" zaten ${r.brand} firmasına bağlı.`)
    }

    let next: Settings = {
      ...s,
      aliases: [
        ...s.aliases.filter((a) => brandKey(a.brand) !== targetKey),
        ...aliasNames.filter((a) => brandKey(a) !== targetKey).map((a) => ({ key: a, brand: target })),
      ],
    }
    if (mode.mode === 'add') {
      next.companies = [...s.companies, { name, parent: form.parent || undefined, addedAt: new Date().toISOString() }]
    } else if (!mode.builtin) {
      const has = s.companies.some((c) => brandKey(c.name) === targetKey)
      next.companies = has
        ? s.companies.map((c) => (brandKey(c.name) === targetKey ? { ...c, parent: form.parent || undefined } : c))
        : [...s.companies, { name: target, parent: form.parent || undefined, addedAt: new Date().toISOString() }]
    }
    next = setOwn(next, target, form.own)
    await save(next, mode.mode === 'add' ? `${name} eklendi.` : `${target} güncellendi.`)
    setEditing(null)
  }

  const remove = async (name: string) => {
    const s = await getSettings()
    const key = brandKey(name)
    const next = setOwn(
      {
        ...s,
        companies: s.companies.filter((c) => brandKey(c.name) !== key),
        aliases: s.aliases.filter((a) => brandKey(a.brand) !== key),
      },
      name,
      false
    )
    await save(next, `${name} firma listesinden çıkarıldı.`)
    setRemoving(null)
  }

  const current = editing?.mode === 'edit' ? rows.find((r) => r.name === editing.name) : undefined

  return (
    <Card className='gap-4'>
      <CardHeader className='gap-3'>
        <div className='flex flex-wrap items-start justify-between gap-2'>
          <div>
            <CardTitle className='flex items-center gap-2'><Building2 className='size-5' /> Firmalar</CardTitle>
            <CardDescription>
              Yeni firma ekleyin, satıcı/mağaza adlarını bağlayın. Firmanın Xray dosyası yüklendiğinde Dashboard, Firma Analizi, Karşılaştır,
              Ürün Analizi ve Raporlar'da kendiliğinden görünür.
            </CardDescription>
          </div>
          <Button onClick={() => setEditing({ mode: 'add' })}><Plus /> Firma ekle</Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className='overflow-x-auto rounded-md border'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Firma</TableHead>
                <TableHead>Durum</TableHead>
                <TableHead>Satıcı / mağaza adları</TableHead>
                <TableHead className='text-end'>Rapor</TableHead>
                <TableHead className='w-20' />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.key}>
                  <TableCell className='font-medium'>
                    <BrandBadge brand={r.name} className='text-sm' />
                    {r.parent && <span className='ms-1.5 text-xs text-muted-foreground'>{r.parent} alt markası</span>}
                    {r.custom && <Badge variant='outline' className='ms-2'>eklendi</Badge>}
                  </TableCell>
                  <TableCell>
                    {r.own ? <Badge>Biz ({settings?.ownGroup})</Badge> : <Badge variant='secondary'>Rakip</Badge>}
                  </TableCell>
                  <TableCell className='max-w-96'>
                    <div className='flex flex-wrap gap-1'>
                      {r.fixedAliases.map((a) => <Badge key={a} variant='outline' className='text-muted-foreground'>{a}</Badge>)}
                      {r.aliases.map((a) => <Badge key={a} variant='outline'>{a}</Badge>)}
                      {!r.fixedAliases.length && !r.aliases.length && <span className='text-muted-foreground'>–</span>}
                    </div>
                  </TableCell>
                  <TableCell className='text-end tabular-nums'>{r.reports || <span className='text-muted-foreground'>–</span>}</TableCell>
                  <TableCell>
                    <div className='flex justify-end gap-1'>
                      <Button size='icon' variant='ghost' title='Düzenle' onClick={() => setEditing({ mode: 'edit', name: r.name, builtin: r.builtin })}><Pencil /></Button>
                      {r.custom && <Button size='icon' variant='ghost' title='Listeden çıkar' onClick={() => setRemoving(r.name)}><Trash2 /></Button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      {editing && (
        <CompanyDialog
          key={editing.mode === 'edit' ? editing.name : '__add__'}
          mode={editing}
          initial={
            current
              ? { name: current.name, aliases: current.aliases.join(', '), own: current.own, parent: current.parent ?? '' }
              : { name: '', aliases: '', own: false, parent: '' }
          }
          parentOptions={rows.filter((r) => !r.parent && r.name !== current?.name).map((r) => r.name)}
          onSubmit={(f) => void submit(f, editing)}
          onClose={() => setEditing(null)}
        />
      )}

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>"{removing}" listeden çıkarılsın mı?</DialogTitle>
            <DialogDescription>
              Satıcı adları ve "biz" işareti de kaldırılır. Yüklenmiş raporları silinmez
              {removing && rows.find((r) => r.name === removing)?.reports ? ` (${rows.find((r) => r.name === removing)!.reports} rapor duruyor; Raporlar'dan silebilirsiniz)` : ''}.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setRemoving(null)}>Vazgeç</Button>
            <Button variant='destructive' onClick={() => removing && void remove(removing)}>Çıkar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function CompanyDialog({ mode, initial, parentOptions, onSubmit, onClose }: {
  mode: Editing
  initial: Form
  parentOptions: string[]
  onSubmit: (f: Form) => void
  onClose: () => void
}) {
  const [form, setForm] = useState<Form>(initial)
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))
  const isAdd = mode.mode === 'add'
  const builtin = mode.mode === 'edit' && mode.builtin

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isAdd ? 'Yeni firma' : `${initial.name} düzenle`}</DialogTitle>
          <DialogDescription>
            Dosyadaki "Brand" sütununda bu ad ya da aşağıdaki satıcı/mağaza adlarından biri geçen ürünler bu firmaya yazılır.
          </DialogDescription>
        </DialogHeader>
        <form
          className='space-y-4'
          onSubmit={(e) => {
            e.preventDefault()
            onSubmit(form)
          }}
        >
          {isAdd && (
            <div className='space-y-1.5'>
              <Label htmlFor='company-name'>Firma adı</Label>
              <Input id='company-name' autoFocus value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder='ör. Gorilla' />
            </div>
          )}
          <div className='space-y-1.5'>
            <Label htmlFor='company-aliases'>Satıcı / mağaza / diğer marka adları</Label>
            <Input id='company-aliases' value={form.aliases} onChange={(e) => set({ aliases: e.target.value })} placeholder='virgülle ayırın, ör. Gorilla Store, Gorilla Glue Co' />
            <p className='text-xs text-muted-foreground'>İsteğe bağlı. Büyük/küçük harf ve boşluk fark etmez.</p>
          </div>
          {!builtin && (
            <div className='space-y-1.5'>
              <Label>Alt markası olduğu firma</Label>
              <Select value={form.parent || NONE} onValueChange={(v) => set({ parent: v === NONE ? '' : v })}>
                <SelectTrigger className='w-full'><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Yok (bağımsız firma)</SelectItem>
                  {parentOptions.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <label className='flex items-start gap-2 text-sm'>
            <Checkbox checked={form.own} onCheckedChange={(v) => set({ own: v === true })} className='mt-0.5' />
            <span>
              Bizim firmamız (Lotos Global)
              <span className='block text-xs text-muted-foreground'>İşaretli değilse rakip sayılır. Bizim firmalarda Recent Purchases kuralı uygulanmaz.</span>
            </span>
          </label>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>Vazgeç</Button>
            <Button type='submit'>{isAdd ? 'Ekle' : 'Kaydet'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

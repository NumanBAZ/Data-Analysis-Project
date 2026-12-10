# Rakip Analizi

Helium 10 Excel/CSV dosyalarıyla Amazon rakip analizi yapan Windows masaüstü uygulaması (Tauri + React).

## Kurulum

Gerekenler:

- [Node.js](https://nodejs.org) 20 veya üstü
- pnpm: `npm install -g pnpm`
- Masaüstü uygulaması için: [Rust](https://rustup.rs) ve Tauri'nin [Windows gereksinimleri](https://tauri.app/start/prerequisites/) (Visual Studio C++ Build Tools, WebView2)

Çalıştırma:

```
pnpm install
pnpm tauri dev    # masaüstü uygulaması olarak
pnpm dev          # yalnızca tarayıcıda (http://localhost:5173)
```

Derleme:

```
pnpm build        # web çıktısı: dist/
pnpm tauri build  # Windows kurulum dosyası
```

Uygulama harici bir API veya sunucu kullanmaz; veriler kullanıcının yüklediği Excel/CSV dosyalarından okunur.

## Yeni sürüm yayınlama

Değişiklikleri commit edin, sonra:

```
pnpm release
```

Sürüm numarası otomatik artar, imzalı kurulum dosyası GitHub Releases'a yüklenir.
Kurulu uygulamalar açılışta yeni sürümü görüp "Güncelle" butonu gösterir.

İmza anahtarı: `~/.tauri/rakip-analizi.key` (repoda değil; kaybolursa güncellemeler çalışmaz, yedekleyin).

## Lisans

Arayüz iskeleti MIT lisanslı [shadcn-admin](https://github.com/satnaing/shadcn-admin) üzerine kuruludur; lisans metni `LICENSE` dosyasındadır.

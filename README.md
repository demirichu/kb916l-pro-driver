# KB916L Pro Driver — Cross-Platform WebHID + Tauri v2 Sürücü

**Doğrudan Deneyin (Kurulumsuz WebHID):** [kb916l-pro-driver.pages.dev](https://kb916l-pro-driver.pages.dev) · **Masaüstü Sürümleri (Windows & Linux):** [GitHub Releases](https://github.com/demirichu/kb916l-pro-driver/releases)

**Havit Gamenote KB916L Pro (75% ISO-TR, Hall Effect Manyetik Switch, 8000 Hz)** için tersine mühendislikle geliştirilmiş açık kaynaklı, tek repolu **WebHID + Tauri v2 (Svelte 5 + Tailwind v4 + Rust)** sürücü uygulaması.

Modern arayüzü ve sıfır RAM tüketen sistem tepsisi mimarisiyle; 40 FPS gerçek zamanlı Rust canlı RGB motoru, sistem sesi görselleştirici, Ambilight, donanım FN senkronizasyonu ve kurulum gerektirmeyen Web arayüzünün yanı sıra hem **Windows** hem de **Linux** masaüstü desteği sunar.

![KB916L Pro Driver — Performans, Rapid Trigger ve 8000 Hz Kontrolü](docs/main.png)

> [!WARNING]
> **Aynı Anda Tek İstemci Kullanın (Race Condition Uyarısı):** Web arayüzünü (`WebHID`) ve masaüstü uygulamasını (`Tauri`) **aynı anda açık tutmayın**. İki istemci aynı anda klavyenin HID arayüzüne paket gönderdiğinde yarış durumu (race condition) oluşur; canlı RGB efektleri takılabilir, paketler çakışabilir veya donanım yanıtları tutarsızlaşabilir. Web sürümünü kullanacaksanız sistem tepsisindeki (tray) masaüstü uygulamasını tamamen kapatın.

> [!IMPORTANT]
> **Platform Test Durumu & Bilinen Sınırlar**
> - **Platform Testi:** Proje aktif olarak **Windows** üzerinde geliştirilmiş ve donanım üzerinde test edilmiştir. **Linux** desteği (X11/Wayland Ambilight, PipeWire ses yakalama, `udev` kuralları) mimari olarak uygulanmış ve derlenmiştir ancak henüz gerçek donanım üzerinde kapsamlı test edilmemiştir; geri bildirim ve PR'lar açıktır.
> - **Geliştirme Aşaması:** Tersine mühendislikle geliştirilen erken sürüm (`v1.0.0`) olduğu için ufak hatalar (bug) barındırabilir. Hata bildirimlerini **Issues** sekmesinden paylaşabilirsiniz.
> - **Windows SmartScreen Uyarısı:** Kurulum dosyası (`.exe`) bireysel açık kaynak sertifikasız derlendiği için ilk çalıştırmada *"Windows kişisel bilgisayarınızı korudu"* uyarısı çıkabilir; **Ek bilgi → Yine de çalıştır** adımıyla kurulumu tamamlayabilirsiniz.

---

## Öne Çıkan Özellikler

### Performans & Hall Effect
* **0.01 mm Hassasiyetle Çalıştırma Noktası (0.10 – 4.00 mm):** Global veya tuş bazlı (tıklayarak ya da sürükleyerek çoklu seçim / WASD / Yön grupları) tetikleme noktası.
* **Rapid Trigger (RT):** Ortak veya bağımsız basma/bırakma (trigger/reset) hassasiyeti.
* **PRCS / Snap Tap:** Çift tuş önceliklendirme (SOCD) kuralları ve canlı eşleşme görselleştirmesi.
* **Gelişmiş Tuşlar:** 40 donanım slotu üzerinde **DKS** (Dynamic Keystroke), **MT** (Mod-Tap) ve **TGL** (Toggle).
* **Tuş Atama (KeyMap):** Ana katman (Layer 0) ve FN katmanı (Layer FN) üzerinde 81 tuşun tamamını yeniden atama.
* **USB Polling Rate:** 1000 / 2000 / 4000 / 8000 Hz geçişi ve otomatik yeniden bağlanma.
* **Hall Effect Kalibrasyon:** Her manyetik sensör için canlı ilerleme çubuklu sıfırdan kalibrasyon.
* **WinLock:** Win, Shift+Tab, Alt+Tab ve Alt+F4 donanım kilitleri.

### RGB Aydınlatma & 7/24 Canlı Shader Motoru

https://github.com/user-attachments/assets/928f467e-9c12-4b71-a8a9-dcbca3092a83

![KB916L Pro Driver — 40 FPS Canlı RGB Motoru ve Ses Görselleştirici](docs/rgb.png)

* **Onboard Profiller:** Tuş matrisi (Zone 0) ve 5-LED sol ışık barı (Zone 1) için tüm donanım efektleri, yön, renk ve 5 kademeli parlaklık/hız kontrolü.
* **Canlı RGB Motoru (40 FPS):**
  * **Web + Masaüstü (24 Efekt):** Kuzey Işıkları, Plazma, Metaballs, Su Tankı, Sarkaç & DNA, Sabun Köpüğü, Su Altı Kırılımı, Kara Delik, Akustik Kristal, Hiperuzay, Ateşböceği, Canlı Mercan, Alev Fırtınası (5 varyant), Yaşam Oyunu, Matrix Yağmuru, Sirkadiyen Nefes, Kayan Yazı (Türkçe destekli), Yılan Akışı, Göl Dalgası, Ayna Parıltı, Kalp Atışı, Fırtına & Şimşek, DVD Logosu ve sürükle-boya **Tuş Boyama (Custom Painter)**.
  * **Masaüstü Özel (11 Efekt):** **Ses Görselleştirici** (1024-nokta FFT + sıfır gecikmeli Spectral Flux beat dedektörü, 6 stüdyo modu), **Ambilight**, **Sistem Nabzı** (CPU/RAM/Ağ), **Akıllı Orkestratör**, **Akışkan Yazı**, **İmleç Kinetiği**, **Gözlemci** (Markov tahmincisi), **Kütleçekimi**, **Entropi**, **Tuş Isı Haritası** ve **Dijital Organizma**.
* **Çift Yönlü Onboard / FN Senkronizasyonu:** Canlı RGB parlaklık ve hız barları klavyenin 5 donanım kademesiyle (`0..4`) birebir eşlenir (`%0 / %25 / %50 / %75 / %100` ve `0.30x / 0.65x / 1.00x / 1.60x / 2.30x`). Arayüzden değiştirildiğinde onboard Zone 0 profili de güncellenir; klavyeden `FN` tuşlarıyla yapılan değişiklikler anlık olarak canlı efekte ve arayüze yansır.

### Akıllı Masaüstü Özellikleri & Klavye Arcade
* **Sıfır WebView RAM Tray Mimarisi:** Pencere kapatıldığında WebView bellekten tamamen silinir; arka planda yalnızca Rust HID/RGB motoru ve sistem tepsisi çalışır (~4.8 MB RAM, %0 CPU).

![KB916L Pro Driver — Sistem Tepsisi (Tray) Kaynak Tüketimi (4.8 MB RAM)](docs/tray-ram.png)

* **Akıllı HUD'lar:** F1–F12 satırında 2 saniyelik **Volume HUD**, **Boşta Ekran Koruyucu (Idle Screensaver)**, **Pomodoro Zamanlayıcı** ve aktif pencereye göre **Otomatik Profil Değiştirici (Auto-Profile)**.
* **Klavye Arcade (Misc):** Klavye LED'leri üzerinde oynanabilen 6 oyun: **Yılan (Snake)**, **Refleks/Aim**, **Simon Says**, **Pong**, **Ritim** ve **Lights Out**.

---

## WebHID vs. Masaüstü (Tauri v2) Karşılaştırması

| Özellik | Web Sürümü (Chrome / Edge) | Masaüstü (Windows & Linux) |
|---|---|---|
| Performans, RT, PRCS, DKS/MT, KeyMap, WinLock | Tam Destek | Tam Destek |
| Onboard RGB (Zone 0 & Zone 1) | Tam Destek | Tam Destek |
| 24 Canlı Shader Efekti & Tuş Boyama | Sekme açıkken | 7/24 Arka Plan (Rust 40 FPS) |
| Ambilight, Ses Görselleştirici, Sistem Nabzı, Reaktif Efektler | Kilitli | Tam Destek (Win32 + Linux) |
| Sistem Tepsisi, Autostart, Volume HUD, Auto-Profile | Yok | Tam Destek |
| Kalıcı Ayar Deposu | Tarayıcı `localStorage` | Atomik `state.json` |

---

## Kurulum & Geliştirme

### Gereksinimler
* **Node.js 20+** ve **npm**
* Masaüstü derlemesi için **Rust (stable)** ve **Tauri v2** önkoşulları

```bash
npm install
```

### Web Sürümü
```bash
npm run dev       # Geliştirme sunucusu (http://localhost:5173)
npm run build     # dist/ üretim çıktısı (Cloudflare Pages / GitHub Pages)
```

### Masaüstü Sürümü (Tauri v2)
```bash
npm run tauri dev     # Canlı geliştirme
npm run tauri build   # Platforma özel release paketi (.exe/.msi veya .deb/.AppImage/.rpm)
```

---

## Linux Kurulumu & İzinler

### 1. Derleme Bağımlılıkları (Debian / Ubuntu)
```bash
sudo apt update
sudo apt install -y   libwebkit2gtk-4.1-dev build-essential curl wget file   libxdo-dev libssl-dev libayatana-appindicator3-dev   librsvg2-dev libudev-dev libhidapi-dev pkg-config
```

### 2. USB HID Erişimi (`udev` Kuralı)
Root yetkisi olmadan hem WebHID hem de masaüstü uygulamasının `hidraw` erişimi sağlayabilmesi için repo içerisindeki kural dosyasını sistem dizinine kopyalayın:

```bash
sudo cp udev/99-kb916l-pro.rules /etc/udev/rules.d/
sudo udevadm control --reload-rules
sudo udevadm trigger

```
*(Kural dosyasını indirmeden tek komutla kurmak isterseniz:*
```bash
curl -fsSL https://raw.githubusercontent.com/demirichu/kb916l-pro-driver/main/udev/99-kb916l-pro.rules | sudo tee /etc/udev/rules.d/99-kb916l-pro.rules > /dev/null && sudo udevadm control --reload-rules && sudo udevadm trigger)
```

### 3. Linux Özellik Uyumluluğu
* **Ses Görselleştirici:** PipeWire (`parec` / `pw-record`) ve PulseAudio (`parec`) üzerinden `@DEFAULT_MONITOR@` ile sıfır ayarlı stereo sistem sesi loopback.
* **Ambilight:** X11 oturumlarında dinamik `libX11.so.6` (`XGetImage`) ile ~50 FPS yakalama; Wayland (wlroots/Hyprland/Sway) oturumlarında `grim` fallback desteği.
* **İmleç, Global Tuş Takibi & Auto-Profile:** X11'de native `libX11` (`XQueryPointer`, `XQueryKeymap`, `_NET_ACTIVE_WINDOW`); Wayland'da Hyprland (`hyprctl`) ve Sway (`swaymsg`) desteği.
* **Volume HUD & Idle:** `wpctl` / `pactl` ve `xprintidle` / GNOME `IdleMonitor`.
* **Autostart & Tek Örnek:** `~/.config/autostart/kb916l-pro-driver.desktop` ve `$XDG_RUNTIME_DIR/kb916l-pro-driver.lock` (`flock`).

---

## Donanım FN Kısayolları

| Kombinasyon | İşlev |
|---|---|
| `FN + F1` – `F4` | Müzik Çalar, Ses Kıs, Ses Aç, Sessiz |
| `FN + F5` – `F8` | Durdur, Önceki Parça, Oynat/Duraklat, Sonraki Parça |
| `FN + F9` – `F12` | E-posta, Ana Sayfa, Bilgisayarım, Hesap Makinesi |
| `FN + A` / `FN + S` | Windows Modu / macOS Modu |
| `FN + Win` | Windows Tuşu Kilidi |
| `FN + Ins` / `FN + Del` | Tuş Aydınlatma Modu / Rengi |
| `FN + PgUp` / `FN + PgDn` | Sol Işık Barı Modu / Rengi |
| `FN + ▲` / `FN + ▼` | Parlaklık Artır / Azalt (Canlı RGB ile senkronize) |
| `FN + ◄` / `FN + ►` | Efekt Hızı Azalt / Artır (Canlı RGB ile senkronize) |

---

## Mimari & Klasör Yapısı

```text
├── src/
│   ├── stores/driver.svelte.js      # Merkezi Svelte 5 durum yönetimi & donanım senkronizasyonu
│   ├── components/
│   │   ├── KeyboardStage.svelte     # 60 FPS interaktif SVG klavye sahnesi
│   │   ├── Sidebar.svelte           # Profil yönetimi & sekme navigasyonu
│   │   └── tabs/                    # Performance, PRCS, Advanced, KeyMap, Lighting, WinLock, Misc, AppSettings
│   └── lib/
│       ├── hid/                     # protocol.js (63B HID paketleri) & çift modlu hid-transport.js
│       ├── api/kb916l-api.js        # Donanım API & watchdog
│       ├── config/                  # keyboard-layout.js (TR ISO + FN sembolleri), key-definitions.js, lighting-modes.js
│       ├── ui/                      # keyboard-renderer.js, lighting-engine.js, live-shader-engine.js
│       └── games/                   # Snake, Reflex, Simon, Pong, Rhythm, Lights Out
└── src-tauri/src/
    ├── main.rs                      # Tauri v2 komutları, tray & pencere yaşam döngüsü
    ├── hid.rs                       # Dedicated HID owner thread, 40 FPS akış & FN watchdog
    ├── live_rgb.rs                  # 35+ efektlik Rust 6x22 + 45-LED canlı framebuffer motoru
    ├── audio_vis.rs                 # Radix-2 FFT + Spectral Flux beat detector (WASAPI / PipeWire-PA)
    ├── win32_platform.rs            # Windows (GDI/Win32/COM) & Linux (X11/Wayland/XDG/PipeWire) katmanı
    └── app_state.rs                 # Atomik state.json kalıcılık yöneticisi
```

### Kalıcı Veri Konumu (`state.json`)
* **Windows:** `%APPDATA%\KB916LProWebDriver\state.json`
* **Linux:** `~/.config/KB916LProWebDriver/state.json` (veya `$XDG_CONFIG_HOME/KB916LProWebDriver/state.json`)

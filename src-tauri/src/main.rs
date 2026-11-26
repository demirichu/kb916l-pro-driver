#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app_state;
mod audio_vis;
mod hid;
mod live_rgb;
mod win32_platform;

use app_state::{AppSettings, AppStateManager, PersistedState, PersistedStatePatch};
use hid::{HidManager, HidStatusPayload};
use live_rgb::LiveEffectParams;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    window::Color,
    AppHandle, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder,
};

#[tauri::command]
fn hid_connect(mgr: State<'_, HidManager>) -> Result<HidStatusPayload, String> {
    let product_name = mgr.connect()?;
    Ok(HidStatusPayload {
        connected: true,
        product_name,
    })
}

#[tauri::command]
fn hid_disconnect(mgr: State<'_, HidManager>) {
    mgr.disconnect();
}

#[tauri::command]
fn hid_send_report(
    mgr: State<'_, HidManager>,
    report_id: u8,
    data: Vec<u8>,
) -> Result<(), String> {
    mgr.send_report(report_id, &data)
}

#[tauri::command]
fn hid_status(mgr: State<'_, HidManager>) -> HidStatusPayload {
    HidStatusPayload {
        connected: mgr.is_connected(),
        product_name: mgr.get_product_name(),
    }
}

#[tauri::command]
fn set_live_effect(
    mgr: State<'_, HidManager>,
    store: State<'_, AppStateManager>,
    params: LiveEffectParams,
) {
    store.set_live_lighting(params.clone());
    mgr.set_live_effect(params);
}

#[tauri::command]
fn stop_live_effect(mgr: State<'_, HidManager>, store: State<'_, AppStateManager>) {
    store.set_onboard_lighting();
    mgr.stop_live_effect();
}

#[tauri::command]
fn get_live_state(mgr: State<'_, HidManager>) -> Option<LiveEffectParams> {
    mgr.get_live_state()
}

#[tauri::command]
fn load_persisted_state(store: State<'_, AppStateManager>) -> PersistedState {
    store.get_snapshot()
}

#[tauri::command]
fn patch_persisted_state(
    store: State<'_, AppStateManager>,
    patch: PersistedStatePatch,
) -> Result<PersistedState, String> {
    store.patch(patch)
}

#[tauri::command]
fn update_app_settings(
    mgr: State<'_, HidManager>,
    store: State<'_, AppStateManager>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let saved = store.update_app_settings(settings)?;
    mgr.update_hud_settings(saved.volume_hud_enabled, saved.idle_screensaver_mins);
    Ok(saved)
}

#[tauri::command]
fn set_pomodoro(
    mgr: State<'_, HidManager>,
    active: bool,
    total_secs: u32,
    remaining_secs: f32,
    is_break: bool,
) {
    mgr.set_pomodoro(active, total_secs, remaining_secs, is_break);
}

#[tauri::command]
fn get_config_dir_path(store: State<'_, AppStateManager>) -> String {
    store.config_dir().to_string_lossy().to_string()
}

#[tauri::command]
fn open_config_dir(store: State<'_, AppStateManager>) -> Result<(), String> {
    win32_platform::open_folder_in_explorer(store.config_dir())
}

fn open_or_focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }

    let _ = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("KB916L Pro — Sürücü")
        .inner_size(1280.0, 860.0)
        .min_inner_size(960.0, 680.0)
        .background_color(Color(9, 9, 11, 255))
        .center()
        .build();
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Invalid URL scheme".into());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn main() {
    // Tek örnek koruması: ikinci kez açılırsa mevcut örneği öne getirip çık
    if !win32_platform::acquire_single_instance_mutex() {
        return;
    }

    let launched_by_autostart = std::env::args().any(|a| a == "--autostart");

    let app = tauri::Builder::default()
        .setup(move |app| {
            // Temiz AppData dizini: %APPDATA%\KB916LProWebDriver
            let base_config = app
                .path()
                .config_dir()
                .unwrap_or_else(|_| std::env::temp_dir());
            let config_dir = base_config.join("KB916LProWebDriver");

            let store = AppStateManager::load_or_default(config_dir);
            let snap = store.get_snapshot();

            // state.json'da son mod live_rgb ve seçili efekt varsa doğrudan Rust başlatır
            let initial_live = if snap.last_lighting_mode == "live_rgb" {
                snap.live_rgb_config.clone()
            } else {
                None
            };

            app.manage(store);
            let mgr = HidManager::spawn(app.handle().clone(), initial_live);
            app.manage(mgr);

            // --autostart ile başlatıldıysa ve "Tray'de gizli başlat" açıksa WebView hiç yaratılmaz (0 MB WebView RAM)
            let start_headless = launched_by_autostart && snap.app_settings.start_minimized;
            if !start_headless {
                open_or_focus_main_window(app.handle());
            }

            let show_i = MenuItem::with_id(app, "show", "Sürücüyü Aç", true, None::<&str>)?;
            let stop_live_i = MenuItem::with_id(app, "stop_live", "Canlı RGB Durdur", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &stop_live_i, &quit_i])?;

            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("KB916L Pro Driver");

            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }

            tray.on_menu_event(|app, ev| match ev.id.as_ref() {
                "show" => open_or_focus_main_window(app),
                "stop_live" => {
                    // Kullanıcı tray'den bilerek durdurursa onboard moda geçer
                    app.state::<AppStateManager>().set_onboard_lighting();
                    app.state::<HidManager>().stop_live_effect();
                }
                "quit" => {
                    // Çıkışta klavyeye 0x17 0x00 gönderilir AMA state.json'daki lastLightingMode ezilmez!
                    app.state::<HidManager>().shutdown();
                    app.exit(0);
                }
                _ => {}
            })
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    open_or_focus_main_window(tray.app_handle());
                }
            })
            .build(app)?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            hid_connect,
            hid_disconnect,
            hid_send_report,
            hid_status,
            set_live_effect,
            stop_live_effect,
            get_live_state,
            load_persisted_state,
            patch_persisted_state,
            update_app_settings,
            get_config_dir_path,
            open_config_dir,
            set_pomodoro,
			open_external_url
        ])
        .build(tauri::generate_context!())
        .expect("Tauri başlatılamadı");

    // Pencere X ile kapatıldığında (destroy): minimizeToTray açıksa WebView2 tamamen silinir, Rust + Tray + 7/24 Live RGB yaşar;
    // kapalıysa klavyeye 0x17 0x00 gönderilip (lastLightingMode bozulmadan) tamamen çıkılır.
    app.run(|app_handle, event| {
        if let RunEvent::ExitRequested { api, code, .. } = event {
            if code.is_none() {
                let keep_in_tray = app_handle
                    .state::<AppStateManager>()
                    .get_snapshot()
                    .app_settings
                    .minimize_to_tray;
                if keep_in_tray {
                    api.prevent_exit();
                } else {
                    app_handle.state::<HidManager>().shutdown();
                }
            }
        }
    });
}

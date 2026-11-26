use std::path::Path;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::Duration;

pub const HW_ROWS: usize = 6;
pub const ACTIVE_COLS: usize = 16;
pub const BAR_LEDS: usize = 5;

#[derive(Clone)]
pub struct AmbilightFrame {
    pub valid: bool,
    pub bottom: [[[u8; 3]; ACTIVE_COLS]; HW_ROWS],
    pub left_bar: [[u8; 3]; BAR_LEDS],
}

impl Default for AmbilightFrame {
    fn default() -> Self {
        Self {
            valid: false,
            bottom: [[[4, 7, 16]; ACTIVE_COLS]; HW_ROWS],
            left_bar: [[4, 7, 16]; BAR_LEDS],
        }
    }
}

pub struct AmbilightGrabber {
    active: Arc<AtomicBool>,
    stop: Arc<AtomicBool>,
    latest: Arc<Mutex<AmbilightFrame>>,
}

impl AmbilightGrabber {
    pub fn spawn() -> Self {
        let active = Arc::new(AtomicBool::new(false));
        let stop = Arc::new(AtomicBool::new(false));
        let latest = Arc::new(Mutex::new(AmbilightFrame::default()));

        let a_flag = Arc::clone(&active);
        let s_flag = Arc::clone(&stop);
        let out = Arc::clone(&latest);

        let _ = thread::Builder::new()
            .name("kb916l-ambilight".into())
            .spawn(move || {
                grabber_thread_loop(a_flag, s_flag, out);
            });

        Self { active, stop, latest }
    }

    pub fn set_active(&self, on: bool) {
        self.active.store(on, Ordering::Relaxed);
    }

    pub fn snapshot(&self) -> AmbilightFrame {
        self.latest
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default()
    }
}

impl Drop for AmbilightGrabber {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

// ===========================================================================
// Windows Native FFI Implementations (zero external crate bloat, 60 FPS GDI)
// ===========================================================================
#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::ptr;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const TASK_NAME: &str = "KB916LProDriver";

    #[repr(C)]
    struct Point {
        x: i32,
        y: i32,
    }

    #[repr(C)]
    struct LastInputInfo {
        cb_size: u32,
        dw_time: u32,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    const CLSID_MM_DEVICE_ENUMERATOR: Guid = Guid {
        data1: 0xBCDE0395, data2: 0xE52F, data3: 0x467C,
        data4: [0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E],
    };
    const IID_IMM_DEVICE_ENUMERATOR: Guid = Guid {
        data1: 0xA95664D2, data2: 0x9614, data3: 0x4F35,
        data4: [0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6],
    };
    const IID_IAUDIO_ENDPOINT_VOLUME: Guid = Guid {
        data1: 0x5CDF2C82, data2: 0x841E, data3: 0x4546,
        data4: [0x97, 0x22, 0x0C, 0xF7, 0x40, 0x78, 0x22, 0x9A],
    };

    #[repr(C)]
    struct SystemTime {
        year: u16,
        month: u16,
        day_of_week: u16,
        day: u16,
        hour: u16,
        minute: u16,
        second: u16,
        milliseconds: u16,
    }

    #[repr(C)]
    struct BitmapInfoHeader {
        bi_size: u32,
        bi_width: i32,
        bi_height: i32,
        bi_planes: u16,
        bi_bit_count: u16,
        bi_compression: u32,
        bi_size_image: u32,
        bi_x_pels_per_meter: i32,
        bi_y_pels_per_meter: i32,
        bi_clr_used: u32,
        bi_clr_important: u32,
    }

    #[repr(C)]
    struct BitmapInfo {
        bmi_header: BitmapInfoHeader,
        bmi_colors: [u32; 1],
    }

    const SRCCOPY: u32 = 0x00CC0020;
    const HALFTONE: i32 = 4;
    const DIB_RGB_COLORS: u32 = 0;
    const BI_RGB: u32 = 0;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;

    // Registry & Single-Instance constants
    const HKEY_CURRENT_USER: *mut c_void = 0x8000_0001usize as *mut c_void;
    const KEY_QUERY_VALUE: u32 = 0x0001;
    const KEY_SET_VALUE: u32 = 0x0002;
    const REG_SZ: u32 = 1;
    const ERROR_SUCCESS: u32 = 0;
    const ERROR_ALREADY_EXISTS: u32 = 183;
    const SW_RESTORE: i32 = 9;

    const RUN_KEY_PATH: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    const RUN_VALUE_NAME: &str = "KB916LProDriver";
    const MUTEX_NAME: &str = "Local\\KB916LProDriver_SingleInstance_v1";

    #[link(name = "winmm")]
    extern "system" {
        fn timeBeginPeriod(uPeriod: u32) -> u32;
        fn timeEndPeriod(uPeriod: u32) -> u32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetLocalTime(lpSystemTime: *mut SystemTime);
        fn OpenProcess(dwDesiredAccess: u32, bInheritHandle: i32, dwProcessId: u32) -> *mut c_void;
        fn QueryFullProcessImageNameW(
            hProcess: *mut c_void,
            dwFlags: u32,
            lpExeName: *mut u16,
            lpdwSize: *mut u32,
        ) -> i32;
        fn CloseHandle(hObject: *mut c_void) -> i32;
        fn CreateMutexW(
            lpMutexAttributes: *mut c_void,
            bInitialOwner: i32,
            lpName: *const u16,
        ) -> *mut c_void;
        fn GetLastError() -> u32;
        fn GetTickCount() -> u32;
    }

    #[link(name = "advapi32")]
    extern "system" {
        fn RegCreateKeyExW(
            hKey: *mut c_void,
            lpSubKey: *const u16,
            Reserved: u32,
            lpClass: *mut u16,
            dwOptions: u32,
            samDesired: u32,
            lpSecurityAttributes: *mut c_void,
            phkResult: *mut *mut c_void,
            lpdwDisposition: *mut u32,
        ) -> u32;
        fn RegOpenKeyExW(
            hKey: *mut c_void,
            lpSubKey: *const u16,
            ulOptions: u32,
            samDesired: u32,
            phkResult: *mut *mut c_void,
        ) -> u32;
        fn RegSetValueExW(
            hKey: *mut c_void,
            lpValueName: *const u16,
            Reserved: u32,
            dwType: u32,
            lpData: *const u8,
            cbData: u32,
        ) -> u32;
        fn RegDeleteValueW(hKey: *mut c_void, lpValueName: *const u16) -> u32;
        fn RegQueryValueExW(
            hKey: *mut c_void,
            lpValueName: *const u16,
            lpReserved: *mut u32,
            lpType: *mut u32,
            lpData: *mut u8,
            lpcbData: *mut u32,
        ) -> u32;
        fn RegCloseKey(hKey: *mut c_void) -> u32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn GetAsyncKeyState(vKey: i32) -> i16;
        fn GetCursorPos(lpPoint: *mut Point) -> i32;
        fn GetSystemMetrics(nIndex: i32) -> i32;
        fn GetForegroundWindow() -> *mut c_void;
        fn GetWindowTextLengthW(hWnd: *mut c_void) -> i32;
        fn GetWindowTextW(hWnd: *mut c_void, lpString: *mut u16, nMaxCount: i32) -> i32;
        fn GetWindowThreadProcessId(hWnd: *mut c_void, lpdwProcessId: *mut u32) -> u32;
        fn GetDC(hWnd: *mut c_void) -> *mut c_void;
        fn ReleaseDC(hWnd: *mut c_void, hDC: *mut c_void) -> i32;
        fn FindWindowW(lpClassName: *const u16, lpWindowName: *const u16) -> *mut c_void;
        fn ShowWindow(hWnd: *mut c_void, nCmdShow: i32) -> i32;
        fn SetForegroundWindow(hWnd: *mut c_void) -> i32;
        fn GetLastInputInfo(plii: *mut LastInputInfo) -> i32;
    }

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pvReserved: *mut c_void, dwCoInit: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            rclsid: *const Guid,
            pUnkOuter: *mut c_void,
            dwClsContext: u32,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn CreateCompatibleDC(hdc: *mut c_void) -> *mut c_void;
        fn DeleteDC(hdc: *mut c_void) -> i32;
        fn SelectObject(hdc: *mut c_void, h: *mut c_void) -> *mut c_void;
        fn DeleteObject(ho: *mut c_void) -> i32;
        fn SetStretchBltMode(hdc: *mut c_void, mode: i32) -> i32;
        fn SetBrushOrgEx(hdc: *mut c_void, x: i32, y: i32, lppt: *mut Point) -> i32;
        fn StretchBlt(
            hdcDest: *mut c_void,
            xDest: i32,
            yDest: i32,
            wDest: i32,
            hDest: i32,
            hdcSrc: *mut c_void,
            xSrc: i32,
            ySrc: i32,
            wSrc: i32,
            hSrc: i32,
            rop: u32,
        ) -> i32;
        fn CreateDIBSection(
            hdc: *mut c_void,
            lpbmi: *const BitmapInfo,
            usage: u32,
            ppvBits: *mut *mut c_void,
            hSection: *mut c_void,
            offset: u32,
        ) -> *mut c_void;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    /// Tek örnek koruması: false dönerse uygulama zaten çalışıyordur.
    /// Çalışan pencere açıksa öne getirir.
    pub fn acquire_single_instance_mutex() -> bool {
        unsafe {
            let name = to_wide(MUTEX_NAME);
            let handle = CreateMutexW(ptr::null_mut(), 0, name.as_ptr());
            if handle.is_null() {
                return true;
            }
            if GetLastError() == ERROR_ALREADY_EXISTS {
                let title = to_wide("KB916L Pro — Sürücü");
                let hwnd = FindWindowW(ptr::null(), title.as_ptr());
                if !hwnd.is_null() {
                    ShowWindow(hwnd, SW_RESTORE);
                    SetForegroundWindow(hwnd);
                }
                CloseHandle(handle);
                return false;
            }
            // Handle proses ömrü boyunca açık tutulur (OS çıkışta temizler)
            true
        }
    }

    fn xml_escape(s: &str) -> String {
        let mut out = String::with_capacity(s.len() + 8);
        for ch in s.chars() {
            match ch {
                '&' => out.push_str("&amp;"),
                '<' => out.push_str("&lt;"),
                '>' => out.push_str("&gt;"),
                '"' => out.push_str("&quot;"),
                '\'' => out.push_str("&apos;"),
                _ => out.push(ch),
            }
        }
        out
    }

    fn current_windows_user() -> Option<String> {
        let user = std::env::var("USERNAME").ok().filter(|s| !s.is_empty())?;
        if let Ok(domain) = std::env::var("USERDOMAIN") {
            if !domain.is_empty() {
                return Some(format!("{domain}\\{user}"));
            }
        }
        Some(user)
    }

    fn has_registry_run() -> bool {
        unsafe {
            let subkey = to_wide(RUN_KEY_PATH);
            let val_name = to_wide(RUN_VALUE_NAME);
            let mut hkey: *mut c_void = ptr::null_mut();
            if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_QUERY_VALUE, &mut hkey)
                != ERROR_SUCCESS
            {
                return false;
            }
            let mut size: u32 = 0;
            let res = RegQueryValueExW(
                hkey,
                val_name.as_ptr(),
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
                &mut size,
            );
            RegCloseKey(hkey);
            res == ERROR_SUCCESS && size > 2
        }
    }

    fn set_registry_run(exe: &Path) -> Result<(), String> {
        unsafe {
            let subkey = to_wide(RUN_KEY_PATH);
            let val_name = to_wide(RUN_VALUE_NAME);
            let mut hkey: *mut c_void = ptr::null_mut();
            let status = RegCreateKeyExW(
                HKEY_CURRENT_USER,
                subkey.as_ptr(),
                0,
                ptr::null_mut(),
                0,
                KEY_SET_VALUE,
                ptr::null_mut(),
                &mut hkey,
                ptr::null_mut(),
            );
            if status != ERROR_SUCCESS {
                return Err(format!("Registry Run anahtarı açılamadı (kod: {status})"));
            }

            let cmd = format!("\"{}\" --autostart", exe.to_string_lossy());
            let wide = to_wide(&cmd);
            let byte_len = (wide.len() * std::mem::size_of::<u16>()) as u32;
            let st = RegSetValueExW(
                hkey,
                val_name.as_ptr(),
                0,
                REG_SZ,
                wide.as_ptr() as *const u8,
                byte_len,
            );
            RegCloseKey(hkey);
            if st == ERROR_SUCCESS {
                Ok(())
            } else {
                Err(format!("Otomatik başlatma yazılamadı (kod: {st})"))
            }
        }
    }

    fn delete_registry_run() -> Result<(), String> {
        unsafe {
            let subkey = to_wide(RUN_KEY_PATH);
            let val_name = to_wide(RUN_VALUE_NAME);
            let mut hkey: *mut c_void = ptr::null_mut();
            let status = RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_SET_VALUE, &mut hkey);
            if status != ERROR_SUCCESS {
                return Ok(());
            }
            let st = RegDeleteValueW(hkey, val_name.as_ptr());
            RegCloseKey(hkey);
            // ERROR_FILE_NOT_FOUND (2) zaten silinmiş demektir
            if st == ERROR_SUCCESS || st == 2 {
                Ok(())
            } else {
                Err(format!("Registry Run kaydı kaldırılamadı (kod: {st})"))
            }
        }
    }

    fn has_scheduled_task() -> bool {
        Command::new("schtasks.exe")
            .args(["/Query", "/TN", TASK_NAME])
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }

    fn delete_scheduled_task() {
        let _ = Command::new("schtasks.exe")
            .args(["/Delete", "/TN", TASK_NAME, "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }

    /// Windows'un HKCU\Run (~10 sn) StartupDelay gecikmesini bypass etmek için
    /// mevcut kullanıcıya özel, pilsiz/süresiz (PT0S) ONLOGON Task Scheduler görevi oluşturur.
    fn create_scheduled_task(exe: &Path) -> Result<(), String> {
        let user_id = current_windows_user()
            .ok_or_else(|| "Windows kullanıcı adı alınamadı".to_string())?;
        let user_xml = xml_escape(&user_id);
        let exe_xml = xml_escape(&exe.to_string_lossy());
        let workdir_xml = exe
            .parent()
            .map(|p| xml_escape(&p.to_string_lossy()))
            .unwrap_or_default();

        let xml = format!(
            "<?xml version=\"1.0\" encoding=\"UTF-16\"?>\r\n\
<Task version=\"1.2\" xmlns=\"http://schemas.microsoft.com/windows/2004/02/mit/task\">\r\n\
  <RegistrationInfo>\r\n\
    <Description>KB916L Pro Driver — Gecikmesiz Oturum Başlatma</Description>\r\n\
  </RegistrationInfo>\r\n\
  <Triggers>\r\n\
    <LogonTrigger>\r\n\
      <Enabled>true</Enabled>\r\n\
      <UserId>{user_xml}</UserId>\r\n\
    </LogonTrigger>\r\n\
  </Triggers>\r\n\
  <Principals>\r\n\
    <Principal id=\"Author\">\r\n\
      <UserId>{user_xml}</UserId>\r\n\
      <LogonType>InteractiveToken</LogonType>\r\n\
      <RunLevel>LeastPrivilege</RunLevel>\r\n\
    </Principal>\r\n\
  </Principals>\r\n\
  <Settings>\r\n\
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>\r\n\
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>\r\n\
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>\r\n\
    <AllowHardTerminate>false</AllowHardTerminate>\r\n\
    <StartWhenAvailable>true</StartWhenAvailable>\r\n\
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>\r\n\
    <IdleSettings>\r\n\
      <StopOnIdleEnd>false</StopOnIdleEnd>\r\n\
      <RestartOnIdle>false</RestartOnIdle>\r\n\
    </IdleSettings>\r\n\
    <AllowStartOnDemand>true</AllowStartOnDemand>\r\n\
    <Enabled>true</Enabled>\r\n\
    <Hidden>false</Hidden>\r\n\
    <RunOnlyIfIdle>false</RunOnlyIfIdle>\r\n\
    <WakeToRun>false</WakeToRun>\r\n\
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>\r\n\
    <Priority>5</Priority>\r\n\
  </Settings>\r\n\
  <Actions Context=\"Author\">\r\n\
    <Exec>\r\n\
      <Command>{exe_xml}</Command>\r\n\
      <Arguments>--autostart</Arguments>\r\n\
      <WorkingDirectory>{workdir_xml}</WorkingDirectory>\r\n\
    </Exec>\r\n\
  </Actions>\r\n\
</Task>\r\n"
        );

        let mut utf16_bytes = Vec::with_capacity(2 + xml.len() * 2);
        utf16_bytes.extend_from_slice(&[0xFF, 0xFE]); // UTF-16LE BOM
        for unit in xml.encode_utf16() {
            utf16_bytes.extend_from_slice(&unit.to_le_bytes());
        }

        let tmp_xml = std::env::temp_dir()
            .join(format!("kb916l_autostart_{}.xml", std::process::id()));
        std::fs::write(&tmp_xml, &utf16_bytes)
            .map_err(|e| format!("Geçici görev XML dosyası yazılamadı: {e}"))?;

        let status = Command::new("schtasks.exe")
            .args(["/Create", "/TN", TASK_NAME, "/XML"])
            .arg(&tmp_xml)
            .arg("/F")
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();

        let _ = std::fs::remove_file(&tmp_xml);

        match status {
            Ok(s) if s.success() => Ok(()),
            Ok(s) => Err(format!("Görev Zamanlayıcı oluşturulamadı (kod: {:?})", s.code())),
            Err(e) => Err(format!("schtasks.exe çalıştırılamadı: {e}")),
        }
    }

    pub fn is_autostart_enabled() -> bool {
        has_scheduled_task() || has_registry_run()
    }

    pub fn set_autostart(enabled: bool) -> Result<(), String> {
        if enabled {
            let exe = std::env::current_exe()
                .map_err(|e| format!("Uygulama yolu alınamadı: {e}"))?;
            // Öncelik: Gecikmesiz Task Scheduler ONLOGON; izin kısıtı varsa HKCU\Run fallback
            if create_scheduled_task(&exe).is_ok() {
                let _ = delete_registry_run();
                Ok(())
            } else {
                set_registry_run(&exe)
            }
        } else {
            delete_scheduled_task();
            delete_registry_run()
        }
    }

    pub fn open_folder_in_explorer(path: &Path) -> Result<(), String> {
        std::process::Command::new("explorer.exe")
            .arg(path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Klasör açılamadı: {e}"))
    }

    pub fn enable_high_res_timer() {
        unsafe {
            timeBeginPeriod(1);
        }
    }

    pub fn disable_high_res_timer() {
        unsafe {
            timeEndPeriod(1);
        }
    }

    pub fn get_local_hour_f32() -> f32 {
        unsafe {
            let mut st = SystemTime {
                year: 0, month: 0, day_of_week: 0, day: 0,
                hour: 0, minute: 0, second: 0, milliseconds: 0,
            };
            GetLocalTime(&mut st);
            st.hour as f32 + st.minute as f32 / 60.0
        }
    }

    #[inline]
    pub fn is_vk_down(vk: i32) -> bool {
        unsafe { (GetAsyncKeyState(vk) as u16 & 0x8000) != 0 }
    }

    pub fn get_cursor_pos() -> (i32, i32) {
        unsafe {
            let mut pt = Point { x: 0, y: 0 };
            GetCursorPos(&mut pt);
            (pt.x, pt.y)
        }
    }

    pub fn get_idle_seconds() -> u32 {
        unsafe {
            let mut lii = LastInputInfo {
                cb_size: std::mem::size_of::<LastInputInfo>() as u32,
                dw_time: 0,
            };
            if GetLastInputInfo(&mut lii) != 0 {
                let now = GetTickCount();
                now.wrapping_sub(lii.dw_time) / 1000
            } else {
                0
            }
        }
    }

    struct ThreadVolumeCom {
        enumerator: *mut c_void,
        need_uninit: bool,
    }

    impl ThreadVolumeCom {
        fn new() -> Self {
            unsafe {
                let hr = CoInitializeEx(ptr::null_mut(), 0);
                let need_uninit = hr >= 0;
                let mut enumerator: *mut c_void = ptr::null_mut();
                if CoCreateInstance(
                    &CLSID_MM_DEVICE_ENUMERATOR,
                    ptr::null_mut(),
                    0x17,
                    &IID_IMM_DEVICE_ENUMERATOR,
                    &mut enumerator,
                ) < 0
                {
                    enumerator = ptr::null_mut();
                }
                Self {
                    enumerator,
                    need_uninit,
                }
            }
        }
    }

    impl Drop for ThreadVolumeCom {
        fn drop(&mut self) {
            unsafe {
                if !self.enumerator.is_null() {
                    let vtbl_e = *(self.enumerator as *const *const *const c_void);
                    let f_rel_e: unsafe extern "system" fn(*mut c_void) -> u32 =
                        std::mem::transmute(*vtbl_e.add(2));
                    let _ = f_rel_e(self.enumerator);
                    self.enumerator = ptr::null_mut();
                }
                if self.need_uninit {
                    CoUninitialize();
                }
            }
        }
    }

    thread_local! {
        static WIN_VOL_COM: ThreadVolumeCom = ThreadVolumeCom::new();
    }

    pub fn get_master_volume() -> Option<(f32, bool)> {
        WIN_VOL_COM.with(|ctx| unsafe {
            let enumerator = ctx.enumerator;
            if enumerator.is_null() {
                return None;
            }
            let vtbl_e = *(enumerator as *const *const *const c_void);
            let f_get_def: unsafe extern "system" fn(*mut c_void, u32, u32, *mut *mut c_void) -> i32 =
                std::mem::transmute(*vtbl_e.add(4));

            let mut dev: *mut c_void = ptr::null_mut();
            let ok_dev = f_get_def(enumerator, 0, 0, &mut dev) >= 0 && !dev.is_null();
            if !ok_dev {
                return None;
            }

            let vtbl_d = *(dev as *const *const *const c_void);
            let f_act: unsafe extern "system" fn(*mut c_void, *const Guid, u32, *mut c_void, *mut *mut c_void) -> i32 =
                std::mem::transmute(*vtbl_d.add(3));
            let f_rel_d: unsafe extern "system" fn(*mut c_void) -> u32 =
                std::mem::transmute(*vtbl_d.add(2));

            let mut vol_ep: *mut c_void = ptr::null_mut();
            let ok_ep = f_act(dev, &IID_IAUDIO_ENDPOINT_VOLUME, 0x17, ptr::null_mut(), &mut vol_ep) >= 0 && !vol_ep.is_null();
            let _ = f_rel_d(dev);
            if !ok_ep {
                return None;
            }

            let vtbl_v = *(vol_ep as *const *const *const c_void);
            let f_rel_v: unsafe extern "system" fn(*mut c_void) -> u32 =
                std::mem::transmute(*vtbl_v.add(2));
            // IAudioEndpointVolume::GetMasterVolumeLevelScalar = vtable slot 9
            let f_get_vol: unsafe extern "system" fn(*mut c_void, *mut f32) -> i32 =
                std::mem::transmute(*vtbl_v.add(9));
            // IAudioEndpointVolume::GetMute = vtable slot 15
            let f_get_mute: unsafe extern "system" fn(*mut c_void, *mut i32) -> i32 =
                std::mem::transmute(*vtbl_v.add(15));

            let mut level = 0.0f32;
            let mut muted = 0i32;
            let ok1 = f_get_vol(vol_ep, &mut level) >= 0;
            let _ = f_get_mute(vol_ep, &mut muted);
            let _ = f_rel_v(vol_ep);
            if ok1 {
                Some((level.clamp(0.0, 1.0), muted != 0))
            } else {
                None
            }
        })
    }

    pub fn get_screen_size() -> (i32, i32) {
        unsafe {
            let w = GetSystemMetrics(0).max(1);
            let h = GetSystemMetrics(1).max(1);
            (w, h)
        }
    }

    pub fn get_foreground_window_info() -> (String, String) {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.is_null() {
                return (String::new(), String::new());
            }
            let len = GetWindowTextLengthW(hwnd);
            let title = if len > 0 {
                let mut buf = vec![0u16; (len + 1) as usize];
                let copied = GetWindowTextW(hwnd, buf.as_mut_ptr(), len + 1);
                String::from_utf16_lossy(&buf[..copied.max(0) as usize]).to_lowercase()
            } else {
                String::new()
            };

            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            let mut proc_name = String::new();
            if pid != 0 {
                let hproc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
                if !hproc.is_null() {
                    let mut pbuf = vec![0u16; 512];
                    let mut size = pbuf.len() as u32;
                    if QueryFullProcessImageNameW(hproc, 0, pbuf.as_mut_ptr(), &mut size) != 0 {
                        let full = String::from_utf16_lossy(&pbuf[..size as usize]);
                        if let Some(name) = full.rsplit('\\').next() {
                            proc_name = name.to_lowercase();
                        }
                    }
                    CloseHandle(hproc);
                }
            }
            (title, proc_name)
        }
    }

    unsafe fn make_dib(hdc: *mut c_void, w: i32, h: i32) -> (*mut c_void, *mut u8) {
        let bmi = BitmapInfo {
            bmi_header: BitmapInfoHeader {
                bi_size: std::mem::size_of::<BitmapInfoHeader>() as u32,
                bi_width: w,
                bi_height: -h,
                bi_planes: 1,
                bi_bit_count: 32,
                bi_compression: BI_RGB,
                bi_size_image: 0,
                bi_x_pels_per_meter: 0,
                bi_y_pels_per_meter: 0,
                bi_clr_used: 0,
                bi_clr_important: 0,
            },
            bmi_colors: [0],
        };
        let mut bits: *mut c_void = ptr::null_mut();
        let hbmp = CreateDIBSection(hdc, &bmi, DIB_RGB_COLORS, &mut bits, ptr::null_mut(), 0);
        (hbmp, bits as *mut u8)
    }

    pub fn grabber_thread_loop(
        active: Arc<AtomicBool>,
        stop: Arc<AtomicBool>,
        latest: Arc<Mutex<AmbilightFrame>>,
    ) {
        const BW: i32 = 128;
        const BH: i32 = 48;
        const LW: i32 = 8;
        const LH: i32 = 20;

        unsafe {
            let hdc_screen = GetDC(ptr::null_mut());
            if hdc_screen.is_null() {
                return;
            }
            let hdc_bot = CreateCompatibleDC(hdc_screen);
            let hdc_left = CreateCompatibleDC(hdc_screen);
            SetStretchBltMode(hdc_bot, HALFTONE);
            SetBrushOrgEx(hdc_bot, 0, 0, ptr::null_mut());
            SetStretchBltMode(hdc_left, HALFTONE);
            SetBrushOrgEx(hdc_left, 0, 0, ptr::null_mut());

            let (bmp_bot, ptr_bot) = make_dib(hdc_bot, BW, BH);
            let (bmp_left, ptr_left) = make_dib(hdc_left, LW, LH);
            let old_bot = SelectObject(hdc_bot, bmp_bot);
            let old_left = SelectObject(hdc_left, bmp_left);

            let mut frame = AmbilightFrame::default();

            while !stop.load(Ordering::Relaxed) {
                if !active.load(Ordering::Relaxed) {
                    thread::sleep(Duration::from_millis(60));
                    continue;
                }

                let (sw, sh) = get_screen_size();
                if sw > 0 && sh > 0 && !ptr_bot.is_null() && !ptr_left.is_null() {
                    let y_bot = (sh as f32 * 0.62) as i32;
                    let h_bot = (sh - y_bot).max(1);
                    let w_left = ((sw as f32 * 0.07) as i32).max(1);

                    let ok1 = StretchBlt(hdc_bot, 0, 0, BW, BH, hdc_screen, 0, y_bot, sw, h_bot, SRCCOPY);
                    let ok2 = StretchBlt(hdc_left, 0, 0, LW, LH, hdc_screen, 0, 0, w_left, sh, SRCCOPY);

                    if ok1 != 0 && ok2 != 0 {
                        let bot_slice = std::slice::from_raw_parts(ptr_bot, (BW * BH * 4) as usize);
                        let left_slice = std::slice::from_raw_parts(ptr_left, (LW * LH * 4) as usize);

                        for r in 0..HW_ROWS {
                            for c in 0..ACTIVE_COLS {
                                let mut sr = 0u32;
                                let mut sg = 0u32;
                                let mut sb = 0u32;
                                for dy in 0..8 {
                                    let row_off = ((r * 8 + dy) * (BW as usize)) * 4;
                                    for dx in 0..8 {
                                        let i = row_off + (c * 8 + dx) * 4;
                                        sb += bot_slice[i] as u32;
                                        sg += bot_slice[i + 1] as u32;
                                        sr += bot_slice[i + 2] as u32;
                                    }
                                }
                                frame.bottom[r][c] = [(sr >> 6) as u8, (sg >> 6) as u8, (sb >> 6) as u8];
                            }
                        }

                        for i in 0..BAR_LEDS {
                            let mut sr = 0u32;
                            let mut sg = 0u32;
                            let mut sb = 0u32;
                            for dy in 0..4 {
                                let row_off = ((i * 4 + dy) * (LW as usize)) * 4;
                                for dx in 0..8 {
                                    let off = row_off + dx * 4;
                                    sb += left_slice[off] as u32;
                                    sg += left_slice[off + 1] as u32;
                                    sr += left_slice[off + 2] as u32;
                                }
                            }
                            frame.left_bar[i] = [(sr >> 5) as u8, (sg >> 5) as u8, (sb >> 5) as u8];
                        }

                        frame.valid = true;
                        if let Ok(mut guard) = latest.lock() {
                            *guard = frame.clone();
                        }
                    }
                }

                thread::sleep(Duration::from_millis(18));
            }

            SelectObject(hdc_bot, old_bot);
            SelectObject(hdc_left, old_left);
            DeleteObject(bmp_bot);
            DeleteObject(bmp_left);
            DeleteDC(hdc_bot);
            DeleteDC(hdc_left);
            ReleaseDC(ptr::null_mut(), hdc_screen);
        }
    }
}

// ===========================================================================
// Linux Native Platform Implementation (X11 dlopen + Wayland/PipeWire/XDG)
// ===========================================================================
#[cfg(target_os = "linux")]
mod imp {
    use super::*;
    use libc::{c_char, c_int, c_long, c_uint, c_ulong, c_void};
    use std::ffi::CString;
    use std::fs;
    use std::os::unix::io::IntoRawFd;
    use std::path::PathBuf;
    use std::process::{Command, Stdio};
    use std::ptr;
    use std::sync::OnceLock;
    use std::time::Instant;

    const AUTOSTART_DESKTOP_NAME: &str = "kb916l-pro-driver.desktop";

    fn autostart_file_path() -> Option<PathBuf> {
        let base = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))?;
        Some(base.join("autostart").join(AUTOSTART_DESKTOP_NAME))
    }

    /// Tek örnek koruması: flock ile kilitli dosya tutar.
    pub fn acquire_single_instance_mutex() -> bool {
        let lock_dir = std::env::var_os("XDG_RUNTIME_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir);
        let lock_path = lock_dir.join("kb916l-pro-driver.lock");
        let file = match fs::OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .open(&lock_path)
        {
            Ok(f) => f,
            Err(_) => return true,
        };
        let fd = file.into_raw_fd();
        let rc = unsafe { libc::flock(fd, libc::LOCK_EX | libc::LOCK_NB) };
        if rc != 0 {
            unsafe { libc::close(fd) };
            return false;
        }
        // fd proses ömrü boyunca açık bırakılır; çekirdek çıkışta kilidi serbest bırakır.
        true
    }

    pub fn is_autostart_enabled() -> bool {
        autostart_file_path().map(|p| p.exists()).unwrap_or(false)
    }

    pub fn set_autostart(enabled: bool) -> Result<(), String> {
        let path = autostart_file_path()
            .ok_or_else(|| "Kullanıcı config dizini (HOME/XDG_CONFIG_HOME) bulunamadı".to_string())?;
        if enabled {
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Autostart dizini oluşturulamadı: {e}"))?;
            }
            let exe = std::env::current_exe()
                .map_err(|e| format!("Uygulama yolu alınamadı: {e}"))?;
            let desktop = format!(
                "[Desktop Entry]\nType=Application\nVersion=1.0\nName=KB916L Pro Driver\nComment=Havit Gamenote KB916L Pro RGB & Hall Effect Driver\nExec=\"{}\" --autostart\nTerminal=false\nX-GNOME-Autostart-enabled=true\n",
                exe.to_string_lossy()
            );
            fs::write(&path, desktop)
                .map_err(|e| format!("Autostart .desktop dosyası yazılamadı: {e}"))?;
            Ok(())
        } else {
            if path.exists() {
                fs::remove_file(&path)
                    .map_err(|e| format!("Autostart .desktop dosyası silinemedi: {e}"))?;
            }
            Ok(())
        }
    }

    pub fn open_folder_in_explorer(path: &Path) -> Result<(), String> {
        Command::new("xdg-open")
            .arg(path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Klasör açılamadı (xdg-open): {e}"))
    }

    pub fn enable_high_res_timer() {}
    pub fn disable_high_res_timer() {}

    pub fn get_local_hour_f32() -> f32 {
        unsafe {
            let t = libc::time(ptr::null_mut());
            let mut tm: libc::tm = std::mem::zeroed();
            if !libc::localtime_r(&t, &mut tm).is_null() {
                tm.tm_hour as f32 + tm.tm_min as f32 / 60.0
            } else {
                14.0
            }
        }
    }

    // -----------------------------------------------------------------------
    // Dinamik libX11.so.6 Köprüsü (compile-time libx11-dev gerektirmez)
    // -----------------------------------------------------------------------
    #[repr(C)]
    struct XImageFuncs {
        create_image: *const c_void,
        destroy_image: Option<unsafe extern "C" fn(*mut XImage) -> c_int>,
        get_pixel: *const c_void,
        put_pixel: *const c_void,
        sub_image: *const c_void,
        add_pixel: *const c_void,
    }

    #[repr(C)]
    struct XImage {
        width: c_int,
        height: c_int,
        xoffset: c_int,
        format: c_int,
        data: *mut c_char,
        byte_order: c_int,
        bitmap_unit: c_int,
        bitmap_bit_order: c_int,
        bitmap_pad: c_int,
        depth: c_int,
        bytes_per_line: c_int,
        bits_per_pixel: c_int,
        red_mask: c_ulong,
        green_mask: c_ulong,
        blue_mask: c_ulong,
        obdata: *mut c_void,
        f: XImageFuncs,
    }

    const ZPIXMAP: c_int = 2;
    const ALL_PLANES: c_ulong = !0;

    struct X11Lib {
        x_open_display: unsafe extern "C" fn(*const c_char) -> *mut c_void,
        x_close_display: unsafe extern "C" fn(*mut c_void) -> c_int,
        x_default_screen: unsafe extern "C" fn(*mut c_void) -> c_int,
        x_root_window: unsafe extern "C" fn(*mut c_void, c_int) -> c_ulong,
        x_display_width: unsafe extern "C" fn(*mut c_void, c_int) -> c_int,
        x_display_height: unsafe extern "C" fn(*mut c_void, c_int) -> c_int,
        x_query_pointer: unsafe extern "C" fn(
            *mut c_void,
            c_ulong,
            *mut c_ulong,
            *mut c_ulong,
            *mut c_int,
            *mut c_int,
            *mut c_int,
            *mut c_int,
            *mut c_uint,
        ) -> c_int,
        x_query_keymap: unsafe extern "C" fn(*mut c_void, *mut c_char) -> c_int,
        x_keysym_to_keycode: unsafe extern "C" fn(*mut c_void, c_ulong) -> u8,
        x_intern_atom: unsafe extern "C" fn(*mut c_void, *const c_char, c_int) -> c_ulong,
        x_get_window_property: unsafe extern "C" fn(
            *mut c_void,
            c_ulong,
            c_ulong,
            c_long,
            c_long,
            c_int,
            c_ulong,
            *mut c_ulong,
            *mut c_int,
            *mut c_ulong,
            *mut c_ulong,
            *mut *mut u8,
        ) -> c_int,
        x_free: unsafe extern "C" fn(*mut c_void) -> c_int,
        x_get_image: unsafe extern "C" fn(
            *mut c_void,
            c_ulong,
            c_int,
            c_int,
            c_uint,
            c_uint,
            c_ulong,
            c_int,
        ) -> *mut XImage,
        x_destroy_image: Option<unsafe extern "C" fn(*mut XImage) -> c_int>,
    }

    unsafe impl Send for X11Lib {}
    unsafe impl Sync for X11Lib {}

    static X11_LIB: OnceLock<Option<X11Lib>> = OnceLock::new();

    fn load_x11() -> Option<&'static X11Lib> {
        X11_LIB
            .get_or_init(|| unsafe {
                let lib_name = CString::new("libX11.so.6").ok()?;
                let handle = libc::dlopen(lib_name.as_ptr(), libc::RTLD_LAZY | libc::RTLD_LOCAL);
                if handle.is_null() {
                    return None;
                }
                let sym = |name: &str| -> *mut c_void {
                    let cs = CString::new(name).unwrap();
                    libc::dlsym(handle, cs.as_ptr())
                };

                // Çoklu thread X11 desteği (Ambilight + HID thread aynı süreçte)
                let p_init_threads = sym("XInitThreads");
                if !p_init_threads.is_null() {
                    let f: unsafe extern "C" fn() -> c_int = std::mem::transmute(p_init_threads);
                    let _ = f();
                }

                let p_open = sym("XOpenDisplay");
                let p_close = sym("XCloseDisplay");
                let p_screen = sym("XDefaultScreen");
                let p_root = sym("XRootWindow");
                let p_dw = sym("XDisplayWidth");
                let p_dh = sym("XDisplayHeight");
                let p_qp = sym("XQueryPointer");
                let p_qk = sym("XQueryKeymap");
                let p_k2c = sym("XKeysymToKeycode");
                let p_atom = sym("XInternAtom");
                let p_gwp = sym("XGetWindowProperty");
                let p_free = sym("XFree");
                let p_gimg = sym("XGetImage");
                let p_dimg = sym("XDestroyImage");

                if p_open.is_null()
                    || p_close.is_null()
                    || p_screen.is_null()
                    || p_root.is_null()
                    || p_dw.is_null()
                    || p_dh.is_null()
                    || p_qp.is_null()
                    || p_qk.is_null()
                    || p_k2c.is_null()
                    || p_atom.is_null()
                    || p_gwp.is_null()
                    || p_free.is_null()
                    || p_gimg.is_null()
                {
                    return None;
                }

                Some(X11Lib {
                    x_open_display: std::mem::transmute(p_open),
                    x_close_display: std::mem::transmute(p_close),
                    x_default_screen: std::mem::transmute(p_screen),
                    x_root_window: std::mem::transmute(p_root),
                    x_display_width: std::mem::transmute(p_dw),
                    x_display_height: std::mem::transmute(p_dh),
                    x_query_pointer: std::mem::transmute(p_qp),
                    x_query_keymap: std::mem::transmute(p_qk),
                    x_keysym_to_keycode: std::mem::transmute(p_k2c),
                    x_intern_atom: std::mem::transmute(p_atom),
                    x_get_window_property: std::mem::transmute(p_gwp),
                    x_free: std::mem::transmute(p_free),
                    x_get_image: std::mem::transmute(p_gimg),
                    x_destroy_image: if p_dimg.is_null() {
                        None
                    } else {
                        Some(std::mem::transmute(p_dimg))
                    },
                })
            })
            .as_ref()
    }

    unsafe fn destroy_ximage(x11: &X11Lib, img: *mut XImage) {
        if img.is_null() {
            return;
        }
        if let Some(f) = x11.x_destroy_image {
            let _ = f(img);
        } else if let Some(f) = (*img).f.destroy_image {
            let _ = f(img);
        }
    }

    struct MainX11State {
        dpy: *mut c_void,
        screen: c_int,
        root: c_ulong,
        atom_active_win: c_ulong,
        atom_wm_pid: c_ulong,
        atom_net_wm_name: c_ulong,
        atom_wm_name: c_ulong,
        atom_utf8: c_ulong,
        keymap: [u8; 32],
        keymap_at: Instant,
        pointer_pos: (i32, i32),
        pointer_mask: u32,
        pointer_at: Instant,
    }

    unsafe impl Send for MainX11State {}

    impl MainX11State {
        fn open() -> Option<Self> {
            let x11 = load_x11()?;
            unsafe {
                let dpy = (x11.x_open_display)(ptr::null());
                if dpy.is_null() {
                    return None;
                }
                let screen = (x11.x_default_screen)(dpy);
                let root = (x11.x_root_window)(dpy, screen);
                let intern = |name: &str| -> c_ulong {
                    let cs = CString::new(name).unwrap();
                    (x11.x_intern_atom)(dpy, cs.as_ptr(), 0)
                };
                let past = Instant::now() - Duration::from_secs(1);
                Some(Self {
                    dpy,
                    screen,
                    root,
                    atom_active_win: intern("_NET_ACTIVE_WINDOW"),
                    atom_wm_pid: intern("_NET_WM_PID"),
                    atom_net_wm_name: intern("_NET_WM_NAME"),
                    atom_wm_name: intern("WM_NAME"),
                    atom_utf8: intern("UTF8_STRING"),
                    keymap: [0u8; 32],
                    keymap_at: past,
                    pointer_pos: (960, 540),
                    pointer_mask: 0,
                    pointer_at: past,
                })
            }
        }

        fn refresh_pointer(&mut self, x11: &X11Lib) {
            if self.pointer_at.elapsed() < Duration::from_millis(6) {
                return;
            }
            unsafe {
                let (mut r_ret, mut c_ret) = (0 as c_ulong, 0 as c_ulong);
                let (mut rx, mut ry, mut wx, mut wy) = (0, 0, 0, 0);
                let mut mask: c_uint = 0;
                if (x11.x_query_pointer)(
                    self.dpy,
                    self.root,
                    &mut r_ret,
                    &mut c_ret,
                    &mut rx,
                    &mut ry,
                    &mut wx,
                    &mut wy,
                    &mut mask,
                ) != 0
                {
                    self.pointer_pos = (rx, ry);
                    self.pointer_mask = mask;
                }
            }
            self.pointer_at = Instant::now();
        }

        fn refresh_keymap(&mut self, x11: &X11Lib) {
            if self.keymap_at.elapsed() < Duration::from_millis(6) {
                return;
            }
            unsafe {
                let mut km = [0 as c_char; 32];
                let _ = (x11.x_query_keymap)(self.dpy, km.as_mut_ptr());
                for i in 0..32 {
                    self.keymap[i] = km[i] as u8;
                }
            }
            self.keymap_at = Instant::now();
        }
    }

    static MAIN_X11: OnceLock<Mutex<Option<MainX11State>>> = OnceLock::new();

    fn with_x11<T>(f: impl FnOnce(&X11Lib, &mut MainX11State) -> T) -> Option<T> {
        let x11 = load_x11()?;
        let lock = MAIN_X11.get_or_init(|| Mutex::new(MainX11State::open()));
        let mut guard = lock.lock().ok()?;
        let state = guard.as_mut()?;
        Some(f(x11, state))
    }

    /// Windows VK kodunu X11 KeySym değerine çevirir (VK_KEY_MAP tam kapsama).
    fn vk_to_x11_keysym(vk: i32) -> Option<c_ulong> {
        let ks: u32 = match vk {
            0x41..=0x5A => (vk as u32) + 0x20, // A-Z -> 'a'-'z'
            0x30..=0x39 => vk as u32,          // 0-9
            0x70..=0x7B => 0xFFBE + (vk - 0x70) as u32, // F1-F12
            0x1B => 0xFF1B, // Escape
            0x09 => 0xFF09, // Tab
            0x14 => 0xFFE5, // Caps_Lock
            0xA0 => 0xFFE1, // Shift_L
            0xA1 => 0xFFE2, // Shift_R
            0xA2 => 0xFFE3, // Control_L
            0xA4 => 0xFFE9, // Alt_L
            0xA5 => 0xFE03, // ISO_Level3_Shift (AltGr)
            0x20 => 0x0020, // space
            0x0D => 0xFF0D, // Return
            0x08 => 0xFF08, // BackSpace
            0x25 => 0xFF51, // Left
            0x26 => 0xFF52, // Up
            0x27 => 0xFF53, // Right
            0x28 => 0xFF54, // Down
            0x2D => 0xFF63, // Insert
            0x2E => 0xFFFF, // Delete
            0x21 => 0xFF55, // Page_Up
            0x22 => 0xFF56, // Page_Down
            0xDB => 0x005B, // bracketleft / Ğ
            0xDD => 0x005D, // bracketright / Ü
            0xBA => 0x003B, // semicolon / Ş
            0xDE => 0x0027, // apostrophe / İ
            0xBF => 0x002F, // slash
            0xDC => 0x005C, // backslash
            0xBC => 0x002C, // comma / Ö
            0xBE => 0x002E, // period / Ç
            0xBD => 0x002D, // minus
            0xBB => 0x003D, // equal
            0xC0 => 0x0060, // grave
            0xE2 => 0x003C, // less (ISO < >)
            _ => return None,
        };
        Some(ks as c_ulong)
    }

    #[inline]
    pub fn is_vk_down(vk: i32) -> bool {
        with_x11(|x11, st| {
            // Fare sol / sağ tık (Cursor Kinetics & Reactive efektler)
            if vk == 0x01 {
                st.refresh_pointer(x11);
                return (st.pointer_mask & 0x100) != 0; // Button1Mask
            }
            if vk == 0x02 {
                st.refresh_pointer(x11);
                return (st.pointer_mask & 0x400) != 0; // Button3Mask
            }
            let Some(ks) = vk_to_x11_keysym(vk) else {
                return false;
            };
            st.refresh_keymap(x11);
            let kc = unsafe { (x11.x_keysym_to_keycode)(st.dpy, ks) } as usize;
            if kc == 0 || kc >= 256 {
                return false;
            }
            (st.keymap[kc >> 3] & (1 << (kc & 7))) != 0
        })
        .unwrap_or(false)
    }

    pub fn get_cursor_pos() -> (i32, i32) {
        with_x11(|x11, st| {
            st.refresh_pointer(x11);
            st.pointer_pos
        })
        .unwrap_or((960, 540))
    }

    pub fn get_screen_size() -> (i32, i32) {
        with_x11(|x11, st| unsafe {
            let w = (x11.x_display_width)(st.dpy, st.screen).max(1);
            let h = (x11.x_display_height)(st.dpy, st.screen).max(1);
            (w, h)
        })
        .unwrap_or((1920, 1080))
    }

    pub fn get_idle_seconds() -> u32 {
        // 1) X11 xprintidle (ms -> s)
        if let Ok(out) = Command::new("xprintidle").output() {
            if out.status.success() {
                if let Ok(ms) = String::from_utf8_lossy(&out.stdout).trim().parse::<u64>() {
                    return (ms / 1000) as u32;
                }
            }
        }
        // 2) GNOME / Mutter Wayland IdleMonitor D-Bus
        if let Ok(out) = Command::new("gdbus")
            .args([
                "call",
                "--session",
                "--dest",
                "org.gnome.Mutter.IdleMonitor",
                "--object-path",
                "/org/gnome/Mutter/IdleMonitor/Core",
                "--method",
                "org.gnome.Mutter.IdleMonitor.GetIdletime",
            ])
            .output()
        {
            if out.status.success() {
                let s = String::from_utf8_lossy(&out.stdout);
                let digits: String = s.chars().filter(|c| c.is_ascii_digit()).collect();
                if let Ok(ms) = digits.parse::<u64>() {
                    return (ms / 1000) as u32;
                }
            }
        }
        0
    }

    pub fn get_master_volume() -> Option<(f32, bool)> {
        // 1) PipeWire (wpctl): "Volume: 0.65" veya "Volume: 0.65 [MUTED]"
        if let Ok(out) = Command::new("wpctl")
            .args(["get-volume", "@DEFAULT_AUDIO_SINK@"])
            .output()
        {
            if out.status.success() {
                let txt = String::from_utf8_lossy(&out.stdout);
                let muted = txt.contains("MUTED");
                for tok in txt.split_whitespace() {
                    if let Ok(v) = tok.parse::<f32>() {
                        return Some((v.clamp(0.0, 1.0), muted));
                    }
                }
            }
        }

        // 2) PulseAudio / pipewire-pulse fallback (pactl)
        if let Ok(out) = Command::new("pactl")
            .args(["get-sink-volume", "@DEFAULT_SINK@"])
            .output()
        {
            if out.status.success() {
                let txt = String::from_utf8_lossy(&out.stdout);
                if let Some(pct_str) = txt.split('%').next().and_then(|s| s.split_whitespace().last()) {
                    if let Ok(pct) = pct_str.parse::<f32>() {
                        let muted = Command::new("pactl")
                            .args(["get-sink-mute", "@DEFAULT_SINK@"])
                            .output()
                            .ok()
                            .map(|o| String::from_utf8_lossy(&o.stdout).contains("yes"))
                            .unwrap_or(false);
                        return Some(((pct / 100.0).clamp(0.0, 1.0), muted));
                    }
                }
            }
        }

        None
    }

    pub fn get_foreground_window_info() -> (String, String) {
        // 1) X11 Native (_NET_ACTIVE_WINDOW + _NET_WM_PID + _NET_WM_NAME)
        if let Some(res) = with_x11(|x11, st| unsafe {
            let mut actual_type: c_ulong = 0;
            let mut actual_fmt: c_int = 0;
            let mut nitems: c_ulong = 0;
            let mut bytes_after: c_ulong = 0;
            let mut prop: *mut u8 = ptr::null_mut();

            let ok = (x11.x_get_window_property)(
                st.dpy,
                st.root,
                st.atom_active_win,
                0,
                1,
                0,
                0,
                &mut actual_type,
                &mut actual_fmt,
                &mut nitems,
                &mut bytes_after,
                &mut prop,
            );
            if ok != 0 || prop.is_null() || nitems == 0 {
                if !prop.is_null() {
                    let _ = (x11.x_free)(prop as *mut c_void);
                }
                return (String::new(), String::new());
            }
            let active_win = *(prop as *const c_ulong);
            let _ = (x11.x_free)(prop as *mut c_void);
            if active_win == 0 {
                return (String::new(), String::new());
            }

            // PID -> /proc/<pid>/comm
            let mut proc_name = String::new();
            let mut pid_prop: *mut u8 = ptr::null_mut();
            let ok_pid = (x11.x_get_window_property)(
                st.dpy,
                active_win,
                st.atom_wm_pid,
                0,
                1,
                0,
                0,
                &mut actual_type,
                &mut actual_fmt,
                &mut nitems,
                &mut bytes_after,
                &mut pid_prop,
            );
            if ok_pid == 0 && !pid_prop.is_null() && nitems > 0 {
                let pid = *(pid_prop as *const u32);
                let _ = (x11.x_free)(pid_prop as *mut c_void);
                if let Ok(comm) = fs::read_to_string(format!("/proc/{pid}/comm")) {
                    proc_name = comm.trim().to_lowercase();
                }
            } else if !pid_prop.is_null() {
                let _ = (x11.x_free)(pid_prop as *mut c_void);
            }

            // Window Title (_NET_WM_NAME -> fallback WM_NAME)
            let mut title = String::new();
            for &atom in &[st.atom_net_wm_name, st.atom_wm_name] {
                let mut t_prop: *mut u8 = ptr::null_mut();
                let req_type = if atom == st.atom_net_wm_name { st.atom_utf8 } else { 0 };
                let ok_t = (x11.x_get_window_property)(
                    st.dpy,
                    active_win,
                    atom,
                    0,
                    256,
                    0,
                    req_type,
                    &mut actual_type,
                    &mut actual_fmt,
                    &mut nitems,
                    &mut bytes_after,
                    &mut t_prop,
                );
                if ok_t == 0 && !t_prop.is_null() && nitems > 0 {
                    let bytes = std::slice::from_raw_parts(t_prop, nitems as usize);
                    title = String::from_utf8_lossy(bytes).to_lowercase();
                    let _ = (x11.x_free)(t_prop as *mut c_void);
                    if !title.is_empty() {
                        break;
                    }
                } else if !t_prop.is_null() {
                    let _ = (x11.x_free)(t_prop as *mut c_void);
                }
            }

            (title, proc_name)
        }) {
            if !res.0.is_empty() || !res.1.is_empty() {
                return res;
            }
        }

        // 2) Wayland Hyprland fallback
        if std::env::var_os("HYPRLAND_INSTANCE_SIGNATURE").is_some() {
            if let Ok(out) = Command::new("hyprctl").args(["activewindow", "-j"]).output() {
                if out.status.success() {
                    if let Ok(v) = serde_json::from_slice::<serde_json::Value>(&out.stdout) {
                        let title = v["title"].as_str().unwrap_or("").to_lowercase();
                        let proc_name = v["class"].as_str().unwrap_or("").to_lowercase();
                        return (title, proc_name);
                    }
                }
            }
        }

        // 3) Wayland Sway fallback
        if std::env::var_os("SWAYSOCK").is_some() {
            if let Ok(out) = Command::new("swaymsg").args(["-t", "get_tree"]).output() {
                if out.status.success() {
                    if let Ok(v) = serde_json::from_slice::<serde_json::Value>(&out.stdout) {
                        if let Some(found) = find_sway_focused(&v) {
                            return found;
                        }
                    }
                }
            }
        }

        (String::new(), String::new())
    }

    fn find_sway_focused(node: &serde_json::Value) -> Option<(String, String)> {
        if node["focused"].as_bool() == Some(true) {
            let title = node["name"].as_str().unwrap_or("").to_lowercase();
            let app = node["app_id"]
                .as_str()
                .or_else(|| node["window_properties"]["class"].as_str())
                .unwrap_or("")
                .to_lowercase();
            return Some((title, app));
        }
        for key in ["nodes", "floating_nodes"] {
            if let Some(arr) = node[key].as_array() {
                for child in arr {
                    if let Some(res) = find_sway_focused(child) {
                        return Some(res);
                    }
                }
            }
        }
        None
    }

    #[inline]
    unsafe fn sample_ximage_rgb(img: &XImage, x: usize, y: usize, r_sh: u32, g_sh: u32, b_sh: u32) -> [u8; 3] {
        let bpp = (img.bits_per_pixel / 8).max(1) as usize;
        let off = y * (img.bytes_per_line as usize) + x * bpp;
        let p = (img.data as *const u8).add(off);
        let px: u64 = match bpp {
            4 => u32::from_ne_bytes([*p, *p.add(1), *p.add(2), *p.add(3)]) as u64,
            3 => (*p as u64) | ((*p.add(1) as u64) << 8) | ((*p.add(2) as u64) << 16),
            _ => 0,
        };
        let r = ((px & (img.red_mask as u64)) >> r_sh) as u8;
        let g = ((px & (img.green_mask as u64)) >> g_sh) as u8;
        let b = ((px & (img.blue_mask as u64)) >> b_sh) as u8;
        [r, g, b]
    }

    fn parse_ppm_p6(bytes: &[u8]) -> Option<(usize, usize, &[u8])> {
        if !bytes.starts_with(b"P6") {
            return None;
        }
        let mut idx = 2usize;
        let mut nums = [0usize; 3];
        let mut found = 0usize;
        while found < 3 && idx < bytes.len() {
            let b = bytes[idx];
            if b == b'#' {
                while idx < bytes.len() && bytes[idx] != b'\n' {
                    idx += 1;
                }
            } else if b.is_ascii_whitespace() {
                idx += 1;
            } else if b.is_ascii_digit() {
                let mut val = 0usize;
                while idx < bytes.len() && bytes[idx].is_ascii_digit() {
                    val = val * 10 + (bytes[idx] - b'0') as usize;
                    idx += 1;
                }
                nums[found] = val;
                found += 1;
            } else {
                return None;
            }
        }
        if found < 3 || idx >= bytes.len() || nums[0] == 0 || nums[1] == 0 {
            return None;
        }
        idx += 1; // Tek whitespace ayırıcıyı atla
        let data = bytes.get(idx..)?;
        if data.len() < nums[0] * nums[1] * 3 {
            return None;
        }
        Some((nums[0], nums[1], data))
    }

    fn grab_wayland_grim_frame(frame: &mut AmbilightFrame) -> bool {
        let Ok(out) = Command::new("grim").args(["-t", "ppm", "-"]).output() else {
            return false;
        };
        if !out.status.success() {
            return false;
        }
        let Some((w, h, rgb)) = parse_ppm_p6(&out.stdout) else {
            return false;
        };

        let y_bot = (h as f32 * 0.62) as usize;
        let h_bot = (h.saturating_sub(y_bot)).max(1);
        let w_left = ((w as f32 * 0.07) as usize).max(1);

        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let mut sr = 0u32;
                let mut sg = 0u32;
                let mut sb = 0u32;
                for dy in 0..4 {
                    let sy = (y_bot + ((r * 4 + dy) * h_bot) / (HW_ROWS * 4)).min(h - 1);
                    for dx in 0..4 {
                        let sx = (((c * 4 + dx) * w) / (ACTIVE_COLS * 4)).min(w - 1);
                        let off = (sy * w + sx) * 3;
                        sr += rgb[off] as u32;
                        sg += rgb[off + 1] as u32;
                        sb += rgb[off + 2] as u32;
                    }
                }
                frame.bottom[r][c] = [(sr >> 4) as u8, (sg >> 4) as u8, (sb >> 4) as u8];
            }
        }

        for i in 0..BAR_LEDS {
            let mut sr = 0u32;
            let mut sg = 0u32;
            let mut sb = 0u32;
            for dy in 0..4 {
                let sy = (((i * 4 + dy) * h) / (BAR_LEDS * 4)).min(h - 1);
                for dx in 0..4 {
                    let sx = ((dx * w_left) / 4).min(w - 1);
                    let off = (sy * w + sx) * 3;
                    sr += rgb[off] as u32;
                    sg += rgb[off + 1] as u32;
                    sb += rgb[off + 2] as u32;
                }
            }
            frame.left_bar[i] = [(sr >> 4) as u8, (sg >> 4) as u8, (sb >> 4) as u8];
        }

        frame.valid = true;
        true
    }

    pub fn grabber_thread_loop(
        active: Arc<AtomicBool>,
        stop: Arc<AtomicBool>,
        latest: Arc<Mutex<AmbilightFrame>>,
    ) {
        let mut frame = AmbilightFrame::default();

        // 1) X11 Native Ambilight (kendi özel Display* bağlantısıyla ~50 FPS)
        if let Some(x11) = load_x11() {
            let dpy = unsafe { (x11.x_open_display)(ptr::null()) };
            if !dpy.is_null() {
                unsafe {
                    let screen = (x11.x_default_screen)(dpy);
                    let root = (x11.x_root_window)(dpy, screen);

                    while !stop.load(Ordering::Relaxed) {
                        if !active.load(Ordering::Relaxed) {
                            thread::sleep(Duration::from_millis(60));
                            continue;
                        }

                        let sw = (x11.x_display_width)(dpy, screen);
                        let sh = (x11.x_display_height)(dpy, screen);
                        if sw > 0 && sh > 0 {
                            let y_bot = (sh as f32 * 0.62) as i32;
                            let h_bot = (sh - y_bot).max(1);
                            let w_left = ((sw as f32 * 0.07) as i32).max(1);

                            let img_bot = (x11.x_get_image)(
                                dpy,
                                root,
                                0,
                                y_bot,
                                sw as c_uint,
                                h_bot as c_uint,
                                ALL_PLANES,
                                ZPIXMAP,
                            );
                            let img_left = (x11.x_get_image)(
                                dpy,
                                root,
                                0,
                                0,
                                w_left as c_uint,
                                sh as c_uint,
                                ALL_PLANES,
                                ZPIXMAP,
                            );

                            if !img_bot.is_null() && !img_left.is_null() {
                                let ib = &*img_bot;
                                let il = &*img_left;
                                let r_sh = ib.red_mask.trailing_zeros();
                                let g_sh = ib.green_mask.trailing_zeros();
                                let b_sh = ib.blue_mask.trailing_zeros();
                                let bw = ib.width.max(1) as usize;
                                let bh = ib.height.max(1) as usize;

                                for r in 0..HW_ROWS {
                                    for c in 0..ACTIVE_COLS {
                                        let mut sr = 0u32;
                                        let mut sg = 0u32;
                                        let mut sb = 0u32;
                                        for dy in 0..4 {
                                            let sy = (((r * 4 + dy) * bh) / (HW_ROWS * 4)).min(bh - 1);
                                            for dx in 0..4 {
                                                let sx = (((c * 4 + dx) * bw) / (ACTIVE_COLS * 4)).min(bw - 1);
                                                let px = sample_ximage_rgb(ib, sx, sy, r_sh, g_sh, b_sh);
                                                sr += px[0] as u32;
                                                sg += px[1] as u32;
                                                sb += px[2] as u32;
                                            }
                                        }
                                        frame.bottom[r][c] = [(sr >> 4) as u8, (sg >> 4) as u8, (sb >> 4) as u8];
                                    }
                                }

                                let lr_sh = il.red_mask.trailing_zeros();
                                let lg_sh = il.green_mask.trailing_zeros();
                                let lb_sh = il.blue_mask.trailing_zeros();
                                let lw = il.width.max(1) as usize;
                                let lh = il.height.max(1) as usize;

                                for i in 0..BAR_LEDS {
                                    let mut sr = 0u32;
                                    let mut sg = 0u32;
                                    let mut sb = 0u32;
                                    for dy in 0..4 {
                                        let sy = (((i * 4 + dy) * lh) / (BAR_LEDS * 4)).min(lh - 1);
                                        for dx in 0..4 {
                                            let sx = ((dx * lw) / 4).min(lw - 1);
                                            let px = sample_ximage_rgb(il, sx, sy, lr_sh, lg_sh, lb_sh);
                                            sr += px[0] as u32;
                                            sg += px[1] as u32;
                                            sb += px[2] as u32;
                                        }
                                    }
                                    frame.left_bar[i] = [(sr >> 4) as u8, (sg >> 4) as u8, (sb >> 4) as u8];
                                }

                                frame.valid = true;
                                if let Ok(mut guard) = latest.lock() {
                                    *guard = frame.clone();
                                }
                            }

                            destroy_ximage(x11, img_bot);
                            destroy_ximage(x11, img_left);
                        }

                        thread::sleep(Duration::from_millis(18));
                    }

                    let _ = (x11.x_close_display)(dpy);
                }
                return;
            }
        }

        // 2) Saf Wayland fallback (grim)
        while !stop.load(Ordering::Relaxed) {
            if !active.load(Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(60));
                continue;
            }
            if grab_wayland_grim_frame(&mut frame) {
                if let Ok(mut guard) = latest.lock() {
                    *guard = frame.clone();
                }
                thread::sleep(Duration::from_millis(55));
            } else {
                thread::sleep(Duration::from_millis(250));
            }
        }
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
mod imp {
    use super::*;
    pub fn acquire_single_instance_mutex() -> bool { true }
    pub fn is_autostart_enabled() -> bool { false }
    pub fn set_autostart(_enabled: bool) -> Result<(), String> { Ok(()) }
    pub fn open_folder_in_explorer(_path: &Path) -> Result<(), String> { Ok(()) }
    pub fn enable_high_res_timer() {}
    pub fn disable_high_res_timer() {}
    pub fn get_local_hour_f32() -> f32 { 14.0 }
    pub fn is_vk_down(_vk: i32) -> bool { false }
    pub fn get_cursor_pos() -> (i32, i32) { (960, 540) }
    pub fn get_idle_seconds() -> u32 { 0 }
    pub fn get_master_volume() -> Option<(f32, bool)> { None }
    pub fn get_screen_size() -> (i32, i32) { (1920, 1080) }
    pub fn get_foreground_window_info() -> (String, String) { (String::new(), String::new()) }
    pub fn grabber_thread_loop(_a: Arc<AtomicBool>, stop: Arc<AtomicBool>, _l: Arc<Mutex<AmbilightFrame>>) {
        while !stop.load(Ordering::Relaxed) {
            thread::sleep(Duration::from_millis(100));
        }
    }
}

pub use imp::*;

//! Detección HID y Raw Input agrupada por `ContainerId` + monitoreo de conexión/desconexión en vivo.
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    ffi::OsStr,
    os::windows::ffi::OsStrExt,
    ptr::null_mut,
    sync::mpsc,
    thread,
    time::Duration,
};
use tauri::{AppHandle, Emitter};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE, HWND, INVALID_HANDLE_VALUE, LPARAM, LRESULT, WPARAM},
    Storage::FileSystem::{FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING},
    System::LibraryLoader::GetModuleHandleW,
    UI::{
        Input::{
            GetRawInputDeviceInfoW, GetRawInputDeviceList, RegisterRawInputDevices,
            RAWINPUTDEVICE, RAWINPUTDEVICELIST, RIDEV_DEVNOTIFY, RIDEV_INPUTSINK, RIDI_DEVICENAME,
            RIM_TYPEHID, RIM_TYPEKEYBOARD, RIM_TYPEMOUSE,
        },
        WindowsAndMessaging::{
            CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW,
            TranslateMessage, HWND_MESSAGE, MSG, WM_INPUT_DEVICE_CHANGE, WNDCLASSW,
        },
    },
};

const GIDC_ARRIVAL: usize = 1;
const GIDC_REMOVAL: usize = 2;

#[repr(C)]
#[allow(non_snake_case)]
struct DEVPROPKEY {
    fmtid: [u8; 16],
    pid: u32,
}

// DEVPKEY_Device_ContainerId = {8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c}, 2 (mixed-endian Windows GUID)
const PKEY_CONTAINER_ID: DEVPROPKEY = DEVPROPKEY {
    fmtid: [
        0x06, 0xd2, 0x7e, 0x8c, 0x8a, 0x3f, 0x27, 0x48, 0xb3, 0xab, 0xae, 0x9e, 0x1f, 0xae, 0xfc,
        0x6c,
    ],
    pid: 2,
};

// DEVPKEY_Device_InstanceId = {78c34fc8-104a-4aca-9ea4-524d52996e57}, 256
const PKEY_INSTANCE_ID: DEVPROPKEY = DEVPROPKEY {
    fmtid: [
        0xc8, 0x4f, 0xc3, 0x78, 0x4a, 0x10, 0xca, 0x4a, 0x9e, 0xa4, 0x52, 0x4d, 0x52, 0x99, 0x6e,
        0x57,
    ],
    pid: 256,
};

#[link(name = "cfgmgr32")]
extern "system" {
    fn CM_Get_Device_Interface_PropertyW(
        pszDeviceInterface: *const u16,
        PropertyKey: *const DEVPROPKEY,
        PropertyType: *mut u32,
        PropertyBuffer: *mut u8,
        PropertyBufferSize: *mut u32,
        ulFlags: u32,
    ) -> i32;
    fn CM_Locate_DevNodeW(pdnDevInst: *mut u32, pDeviceID: *const u16, ulFlags: u32) -> i32;
    fn CM_Get_Parent(pdnDevInst: *mut u32, dnDevInst: u32, ulFlags: u32) -> i32;
    fn CM_Get_Device_IDW(
        dnDevInst: u32,
        Buffer: *mut u16,
        BufferLen: u32,
        ulFlags: u32,
    ) -> i32;
}

#[link(name = "kernel32")]
extern "system" {
    fn CreateFileW(
        lpFileName: *const u16,
        dwDesiredAccess: u32,
        dwShareMode: u32,
        lpSecurityAttributes: *const core::ffi::c_void,
        dwCreationDisposition: u32,
        dwFlagsAndAttributes: u32,
        hTemplateFile: HANDLE,
    ) -> HANDLE;
}

#[link(name = "hid")]
extern "system" {
    fn HidD_GetProductString(
        HidDeviceObject: *mut core::ffi::c_void,
        Buffer: *mut u8,
        BufferLength: u32,
    ) -> i32;
    fn HidD_GetManufacturerString(
        HidDeviceObject: *mut core::ffi::c_void,
        Buffer: *mut u8,
        BufferLength: u32,
    ) -> i32;
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct ConnectedDevice {
    /// Identificador único por dispositivo físico (GUID `ContainerId`).
    pub id: String,
    /// `"keyboard"` o `"mouse"`.
    pub kind: String,
    /// Nombre real del producto HID (o respaldo descriptivo si viene vacío).
    pub raw_name: String,
    pub manufacturer: String,
    pub vid: Option<String>,
    pub pid: Option<String>,
    /// Interfaces HID agrupadas dentro del mismo `ContainerId`.
    pub interfaces: Vec<String>,
    pub is_generic: bool,
}

#[derive(Clone, Debug)]
struct RawEntry {
    raw_type: u32,
    path: String,
    container_id: Option<String>,
    instance_id: Option<String>,
    parent_chain: Vec<String>,
    product: String,
    manufacturer: String,
}

fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(Some(0)).collect()
}

fn format_guid_le(b: &[u8; 16]) -> String {
    let d1 = u32::from_le_bytes([b[0], b[1], b[2], b[3]]);
    let d2 = u16::from_le_bytes([b[4], b[5]]);
    let d3 = u16::from_le_bytes([b[6], b[7]]);
    format!(
        "{d1:08x}-{d2:04x}-{d3:04x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]
    )
}

fn is_null_or_system_container(cid: &str) -> bool {
    let l = cid.to_lowercase();
    l == "00000000-0000-0000-0000-000000000000"
        || l == "00000000-0000-0000-ffff-ffffffffffff"
}

fn extract_hex_part(path_upper: &str, tag: &str) -> Option<String> {
    path_upper
        .split(tag)
        .nth(1)
        .and_then(|s| s.get(..4))
        .filter(|s| s.chars().all(|c| c.is_ascii_hexdigit()))
        .map(str::to_string)
}

fn extract_mi_tag(path_upper: &str) -> Option<String> {
    path_upper
        .split("MI_")
        .nth(1)
        .and_then(|s| s.get(..2))
        .filter(|s| s.chars().all(|c| c.is_ascii_hexdigit()))
        .map(|s| format!("MI_{s}"))
}

fn is_generic_product_name(name: &str) -> bool {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return true;
    }
    let lower = trimmed.to_lowercase();
    matches!(
        lower.as_str(),
        "usb keyboard"
            | "usb mouse"
            | "hid keyboard device"
            | "hid-compliant mouse"
            | "hid-compliant keyboard"
            | "gaming mouse"
            | "gaming keyboard"
            | "wireless mouse"
            | "wireless keyboard"
            | "keyboard"
            | "mouse"
            | "usb optical mouse"
            | "usb input device"
            | "2.4g wireless mouse"
            | "2.4g receiver"
    ) || lower.starts_with("dispositivo usb")
        || lower.starts_with("teclado usb (")
        || lower.starts_with("mouse usb (")
}

fn is_virtual_entry(path: &str, container_id: Option<&str>, parent_chain: &[String]) -> bool {
    let upper = path.to_uppercase();
    if upper.contains("MICROSOFT KEYBOARD RID")
        || upper.contains("HID#UVHID")
        || upper.contains("HID\\UVHID")
        || upper.contains("ROOT#")
    {
        return true;
    }
    if let Some(cid) = container_id {
        if is_null_or_system_container(cid) {
            return true;
        }
    } else if extract_hex_part(&upper, "VID_").is_none() {
        return true;
    }
    for parent in parent_chain {
        let p = parent.to_uppercase();
        if p.starts_with("ROOT\\SYSTEM")
            || p.starts_with("ROOT\\HIDCLASS")
            || p.starts_with("ROOT\\RDP")
            || p.starts_with("LGHUBDEVICE\\")
            || p.contains("UVHID")
        {
            return true;
        }
    }
    false
}

unsafe fn query_container_and_instance(path: &str) -> (Option<String>, Option<String>) {
    let wpath = wide(path);
    let mut ptype = 0u32;

    let mut gbuf = [0u8; 16];
    let mut gsz = 16u32;
    let cid = if CM_Get_Device_Interface_PropertyW(
        wpath.as_ptr(),
        &PKEY_CONTAINER_ID,
        &mut ptype,
        gbuf.as_mut_ptr(),
        &mut gsz,
        0,
    ) == 0
        && gsz == 16
    {
        Some(format_guid_le(&gbuf))
    } else {
        None
    };

    let mut ibuf = [0u16; 512];
    let mut isz = (ibuf.len() * 2) as u32;
    let inst = if CM_Get_Device_Interface_PropertyW(
        wpath.as_ptr(),
        &PKEY_INSTANCE_ID,
        &mut ptype,
        ibuf.as_mut_ptr().cast(),
        &mut isz,
        0,
    ) == 0
        && isz >= 2
    {
        let n = (isz as usize / 2).saturating_sub(1);
        let s = String::from_utf16_lossy(&ibuf[..n])
            .trim_end_matches('\0')
            .to_string();
        if s.is_empty() {
            None
        } else {
            Some(s)
        }
    } else {
        None
    };

    (cid, inst)
}

unsafe fn query_parent_chain(instance_id: &str) -> Vec<String> {
    let mut chain = Vec::new();
    let winst = wide(instance_id);
    let mut dn = 0u32;
    if CM_Locate_DevNodeW(&mut dn, winst.as_ptr(), 0) != 0 {
        return chain;
    }
    for _ in 0..3 {
        let mut parent = 0u32;
        if CM_Get_Parent(&mut parent, dn, 0) != 0 {
            break;
        }
        let mut buf = [0u16; 260];
        if CM_Get_Device_IDW(parent, buf.as_mut_ptr(), buf.len() as u32, 0) != 0 {
            break;
        }
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        let id = String::from_utf16_lossy(&buf[..len]);
        if !id.is_empty() {
            chain.push(id);
        }
        dn = parent;
    }
    chain
}

fn decode_utf16_bytes(buf: &[u8]) -> String {
    let words: Vec<u16> = buf
        .chunks_exact(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .take_while(|&w| w != 0)
        .collect();
    String::from_utf16_lossy(&words).trim().to_string()
}

unsafe fn query_hid_strings(path: &str) -> (String, String) {
    let wpath = wide(path);
    let handle = CreateFileW(
        wpath.as_ptr(),
        0,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        null_mut(),
        OPEN_EXISTING,
        0,
        null_mut(),
    );
    if handle == INVALID_HANDLE_VALUE || handle.is_null() {
        return (String::new(), String::new());
    }
    let mut pbuf = [0u8; 256];
    let prod = if HidD_GetProductString(handle, pbuf.as_mut_ptr(), pbuf.len() as u32) != 0 {
        decode_utf16_bytes(&pbuf)
    } else {
        String::new()
    };
    let mut mbuf = [0u8; 256];
    let mfg = if HidD_GetManufacturerString(handle, mbuf.as_mut_ptr(), mbuf.len() as u32) != 0 {
        decode_utf16_bytes(&mbuf)
    } else {
        String::new()
    };
    CloseHandle(handle);
    (prod, mfg)
}

fn interface_label(raw_type: u32, path_upper: &str) -> String {
    let base = match raw_type {
        t if t == RIM_TYPEMOUSE => "Mouse",
        t if t == RIM_TYPEKEYBOARD => "Teclado",
        _ => "Control HID",
    };
    if let Some(mi) = extract_mi_tag(path_upper) {
        format!("{base} ({mi})")
    } else {
        base.to_string()
    }
}

fn group_raw_entries(entries: Vec<RawEntry>) -> Vec<ConnectedDevice> {
    struct Bucket {
        has_mouse: bool,
        has_keyboard: bool,
        product: String,
        manufacturer: String,
        vid: Option<String>,
        pid: Option<String>,
        interfaces: Vec<String>,
    }

    let mut groups: BTreeMap<String, Bucket> = BTreeMap::new();

    for e in entries {
        if is_virtual_entry(&e.path, e.container_id.as_deref(), &e.parent_chain) {
            continue;
        }
        let group_key = e
            .container_id
            .clone()
            .or_else(|| e.instance_id.clone())
            .unwrap_or_else(|| e.path.to_lowercase());

        let upper = e.path.to_uppercase();
        let vid = extract_hex_part(&upper, "VID_");
        let pid = extract_hex_part(&upper, "PID_");
        let iface = interface_label(e.raw_type, &upper);

        let bucket = groups.entry(group_key).or_insert_with(|| Bucket {
            has_mouse: false,
            has_keyboard: false,
            product: String::new(),
            manufacturer: String::new(),
            vid: None,
            pid: None,
            interfaces: Vec::new(),
        });

        if e.raw_type == RIM_TYPEMOUSE {
            bucket.has_mouse = true;
        } else if e.raw_type == RIM_TYPEKEYBOARD {
            bucket.has_keyboard = true;
        }
        if bucket.product.is_empty() && !e.product.is_empty() {
            bucket.product = e.product.clone();
        }
        if bucket.manufacturer.is_empty() && !e.manufacturer.is_empty() {
            bucket.manufacturer = e.manufacturer.clone();
        }
        if bucket.vid.is_none() {
            bucket.vid = vid;
        }
        if bucket.pid.is_none() {
            bucket.pid = pid;
        }
        if !bucket.interfaces.contains(&iface) {
            bucket.interfaces.push(iface);
        }
    }

    let mut out = Vec::new();
    for (id, b) in groups {
        if !b.has_mouse && !b.has_keyboard {
            continue; // omitir contenedores que solo tienen control HID sin teclado ni mouse
        }
        let kind = if b.has_mouse { "mouse" } else { "keyboard" }.to_string();
        let raw_name = if !b.product.is_empty() {
            b.product
        } else {
            let vp = match (&b.vid, &b.pid) {
                (Some(v), Some(p)) => format!(" ({v}:{p})"),
                _ => String::new(),
            };
            if kind == "mouse" {
                format!("Mouse USB{vp}")
            } else {
                format!("Teclado USB{vp}")
            }
        };
        let is_generic = is_generic_product_name(&raw_name);
        out.push(ConnectedDevice {
            id,
            kind,
            raw_name,
            manufacturer: b.manufacturer,
            vid: b.vid,
            pid: b.pid,
            interfaces: b.interfaces,
            is_generic,
        });
    }

    // Orden estable: mouse primero o teclados primero, luego nombre
    out.sort_by(|a, b| {
        a.kind
            .cmp(&b.kind)
            .then_with(|| a.raw_name.to_lowercase().cmp(&b.raw_name.to_lowercase()))
            .then_with(|| a.id.cmp(&b.id))
    });
    out
}

/// Lista todos los teclados y mouses físicos agrupados por `ContainerId`.
pub fn list_devices() -> Vec<ConnectedDevice> {
    let size = std::mem::size_of::<RAWINPUTDEVICELIST>() as u32;
    let mut entries = Vec::new();
    unsafe {
        let mut n = 0u32;
        GetRawInputDeviceList(null_mut(), &mut n, size);
        if n == 0 {
            return Vec::new();
        }
        let mut list: Vec<RAWINPUTDEVICELIST> = vec![std::mem::zeroed(); n as usize];
        let got = GetRawInputDeviceList(list.as_mut_ptr(), &mut n, size);
        if got == u32::MAX {
            return Vec::new();
        }
        for d in list.iter().take(got as usize) {
            if d.dwType != RIM_TYPEMOUSE && d.dwType != RIM_TYPEKEYBOARD && d.dwType != RIM_TYPEHID
            {
                continue;
            }
            let mut buf = [0u16; 512];
            let mut len = buf.len() as u32;
            let r = GetRawInputDeviceInfoW(
                d.hDevice,
                RIDI_DEVICENAME,
                buf.as_mut_ptr().cast(),
                &mut len,
            );
            if r == u32::MAX || r == 0 {
                continue;
            }
            let path = String::from_utf16_lossy(&buf[..r as usize])
                .trim_end_matches('\0')
                .to_string();
            if path.is_empty() {
                continue;
            }
            let (container_id, instance_id) = query_container_and_instance(&path);
            let parent_chain = instance_id
                .as_deref()
                .map(|id| query_parent_chain(id))
                .unwrap_or_default();
            let (product, manufacturer) = query_hid_strings(&path);
            entries.push(RawEntry {
                raw_type: d.dwType,
                path,
                container_id,
                instance_id,
                parent_chain,
                product,
                manufacturer,
            });
        }
    }
    group_raw_entries(entries)
}

/// Compatibilidad con comando existente `list_keyboards`: devuelve `"VID:PID"` de teclados físicos.
pub fn keyboards() -> Vec<String> {
    let mut found: Vec<String> = list_devices()
        .into_iter()
        .filter(|d| d.kind == "keyboard")
        .filter_map(|d| Some(format!("{}:{}", d.vid?, d.pid?)))
        .collect();
    found.sort();
    found.dedup();
    found
}

/// Ventana oculta Win32 que recibe `WM_INPUT_DEVICE_CHANGE` cuando se conecta o desconecta hardware HID.
pub fn start_hotplug_monitor(app: AppHandle) {
    let (tx, rx) = mpsc::channel::<()>();

    // Hilo con debounce para no saturar con ráfagas de interfaces al enchufar un dispositivo compuesto
    let app_emit = app.clone();
    thread::spawn(move || {
        while rx.recv().is_ok() {
            thread::sleep(Duration::from_millis(260));
            while rx.try_recv().is_ok() {}
            let _ = app_emit.emit("devices-changed", list_devices());
        }
    });

    thread::spawn(move || unsafe {
        static mut TX_PTR: *const mpsc::Sender<()> = null_mut();
        let boxed = Box::new(tx);
        TX_PTR = Box::into_raw(boxed);

        unsafe extern "system" fn wnd_proc(
            hwnd: HWND,
            msg: u32,
            wparam: WPARAM,
            lparam: LPARAM,
        ) -> LRESULT {
            if msg == WM_INPUT_DEVICE_CHANGE {
                if wparam == GIDC_ARRIVAL || wparam == GIDC_REMOVAL {
                    if !TX_PTR.is_null() {
                        let _ = (&*TX_PTR).send(());
                    }
                }
                return 0;
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }

        let class_name = wide("OrynthHotplugWnd");
        let hinst = GetModuleHandleW(null_mut());
        let wc = WNDCLASSW {
            style: 0,
            lpfnWndProc: Some(wnd_proc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: hinst,
            hIcon: null_mut(),
            hCursor: null_mut(),
            hbrBackground: null_mut(),
            lpszMenuName: null_mut(),
            lpszClassName: class_name.as_ptr(),
        };
        RegisterClassW(&wc);

        let hwnd = CreateWindowExW(
            0,
            class_name.as_ptr(),
            class_name.as_ptr(),
            0,
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            null_mut(),
            hinst,
            null_mut(),
        );
        if hwnd.is_null() {
            return;
        }

        let devs = [
            RAWINPUTDEVICE {
                usUsagePage: 0x01,
                usUsage: 0x06, // Keyboard
                dwFlags: RIDEV_DEVNOTIFY | RIDEV_INPUTSINK,
                hwndTarget: hwnd,
            },
            RAWINPUTDEVICE {
                usUsagePage: 0x01,
                usUsage: 0x02, // Mouse
                dwFlags: RIDEV_DEVNOTIFY | RIDEV_INPUTSINK,
                hwndTarget: hwnd,
            },
        ];
        RegisterRawInputDevices(
            devs.as_ptr(),
            devs.len() as u32,
            std::mem::size_of::<RAWINPUTDEVICE>() as u32,
        );

        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk(
        raw_type: u32,
        path: &str,
        cid: Option<&str>,
        product: &str,
        mfg: &str,
        parent: &str,
    ) -> RawEntry {
        RawEntry {
            raw_type,
            path: path.into(),
            container_id: cid.map(str::to_string),
            instance_id: Some(path.into()),
            parent_chain: if parent.is_empty() {
                vec![]
            } else {
                vec![parent.into()]
            },
            product: product.into(),
            manufacturer: mfg.into(),
        }
    }

    #[test]
    fn groups_by_container_id_and_keeps_identical_vid_pid_separate() {
        let entries = vec![
            // X11 Mouse compuesto (mouse + 2 teclados + HID en mismo ContainerId)
            mk(
                RIM_TYPEMOUSE,
                r"\\?\HID#VID_1D57&PID_FA55&MI_01#8&1",
                Some("cid-x11"),
                "X11 Mouse",
                "Beken",
                r"USB\VID_1D57&PID_FA55&MI_01\7&1",
            ),
            mk(
                RIM_TYPEKEYBOARD,
                r"\\?\HID#VID_1D57&PID_FA55&MI_00#8&2",
                Some("cid-x11"),
                "X11 Mouse",
                "Beken",
                r"USB\VID_1D57&PID_FA55&MI_00\7&1",
            ),
            mk(
                RIM_TYPEKEYBOARD,
                r"\\?\HID#VID_1D57&PID_FA55&MI_03#8&3",
                Some("cid-x11"),
                "X11 Mouse",
                "Beken",
                r"USB\VID_1D57&PID_FA55&MI_03\7&1",
            ),
            // Dos teclados idénticos en VID:PID pero distinto ContainerId NO se fusionan
            mk(
                RIM_TYPEKEYBOARD,
                r"\\?\HID#VID_1C4F&PID_0083&MI_00#8&a",
                Some("cid-kbd-1"),
                "USB Keyboard",
                "LIZHI Flash IC",
                r"USB\VID_1C4F&PID_0083&MI_00\7&a",
            ),
            mk(
                RIM_TYPEKEYBOARD,
                r"\\?\HID#VID_1C4F&PID_0083&MI_00#8&b",
                Some("cid-kbd-2"),
                "USB Keyboard",
                "LIZHI Flash IC",
                r"USB\VID_1C4F&PID_0083&MI_00\7&b",
            ),
            // Dispositivos virtuales filtrados
            mk(
                RIM_TYPEKEYBOARD,
                r"\\?\HID#VID_046D&PID_C232#2&b4",
                Some("cid-lg-virt"),
                "",
                "",
                r"LGHUBDEVICE\VID_046D&PID_C232\1&79",
            ),
            mk(
                RIM_TYPEMOUSE,
                r"\\?\HID#UVHID&Col06#1&2d",
                Some("00000000-0000-0000-ffff-ffffffffffff"),
                "Unified Virtual HID",
                "Unified Intents AB",
                r"ROOT\HIDCLASS\0000",
            ),
            mk(
                RIM_TYPEKEYBOARD,
                r"\\?\Microsoft Keyboard RID\0",
                None,
                "",
                "",
                "",
            ),
        ];

        let devs = group_raw_entries(entries);
        assert_eq!(devs.len(), 3);

        let mice: Vec<_> = devs.iter().filter(|d| d.kind == "mouse").collect();
        let kbds: Vec<_> = devs.iter().filter(|d| d.kind == "keyboard").collect();
        assert_eq!(mice.len(), 1);
        assert_eq!(mice[0].id, "cid-x11");
        assert_eq!(mice[0].raw_name, "X11 Mouse");
        assert!(!mice[0].is_generic);
        assert_eq!(mice[0].interfaces.len(), 3);

        assert_eq!(kbds.len(), 2);
        assert_ne!(kbds[0].id, kbds[1].id);
        assert!(kbds[0].is_generic);
        assert!(kbds[1].is_generic);
    }
}

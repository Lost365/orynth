use windows_sys::Win32::UI::Input::*;

/// Teclados que Windows ve por Raw Input, como "VID:PID".
pub fn keyboards() -> Vec<String> {
    let size = std::mem::size_of::<RAWINPUTDEVICELIST>() as u32;
    let mut found = Vec::new();
    unsafe {
        let mut n = 0u32;
        GetRawInputDeviceList(std::ptr::null_mut(), &mut n, size);
        let mut list: Vec<RAWINPUTDEVICELIST> = vec![std::mem::zeroed(); n as usize];
        let got = GetRawInputDeviceList(list.as_mut_ptr(), &mut n, size);
        if got == u32::MAX { return found; }
        for d in list.iter().take(got as usize).filter(|d| d.dwType == RIM_TYPEKEYBOARD) {
            let mut buf = [0u16; 512];
            let mut len = buf.len() as u32;
            let r = GetRawInputDeviceInfoW(d.hDevice, RIDI_DEVICENAME, buf.as_mut_ptr().cast(), &mut len);
            if r == u32::MAX { continue; }
            let path = String::from_utf16_lossy(&buf[..r as usize]).to_uppercase();
            let part = |tag: &str| path.split(tag).nth(1).and_then(|s| s.get(..4)).map(str::to_string);
            if let (Some(v), Some(p)) = (part("VID_"), part("PID_")) {
                found.push(format!("{v}:{p}"));
            }
        }
    }
    found.sort();
    found.dedup();
    found
}

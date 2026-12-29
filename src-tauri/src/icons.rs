//! Extracción real de iconos desde ejecutables instalados en Windows (sin dibujar ni descargar logos).
use std::{
    collections::HashMap,
    ffi::OsStr,
    os::windows::ffi::OsStrExt,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
};
use windows_sys::Win32::{
    Graphics::Gdi::*,
    UI::{
        Shell::{ExtractIconExW, SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON},
        WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO},
    },
};

fn cache() -> &'static Mutex<HashMap<String, Option<String>>> {
    static CACHE: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(Some(0)).collect()
}

fn base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(n & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn crc32(data: &[u8]) -> u32 {
    let mut crc: u32 = 0xFFFF_FFFF;
    for &b in data {
        crc ^= b as u32;
        for _ in 0..8 {
            crc = if crc & 1 != 0 {
                (crc >> 1) ^ 0xEDB8_8320
            } else {
                crc >> 1
            };
        }
    }
    !crc
}

fn adler32(data: &[u8]) -> u32 {
    const MOD: u32 = 65521;
    let (mut a, mut b) = (1u32, 0u32);
    for &byte in data {
        a = (a + byte as u32) % MOD;
        b = (b + a) % MOD;
    }
    (b << 16) | a
}

fn write_png_chunk(out: &mut Vec<u8>, tag: &[u8; 4], body: &[u8]) {
    out.extend_from_slice(&(body.len() as u32).to_be_bytes());
    out.extend_from_slice(tag);
    out.extend_from_slice(body);
    let mut crc_buf = Vec::with_capacity(4 + body.len());
    crc_buf.extend_from_slice(tag);
    crc_buf.extend_from_slice(body);
    out.extend_from_slice(&crc32(&crc_buf).to_be_bytes());
}

/// Codificador PNG RGBA sin dependencias externas (bloques zlib stored).
fn encode_rgba_png(w: u32, h: u32, rgba: &[u8]) -> Vec<u8> {
    let mut raw = Vec::with_capacity(((w * 4 + 1) * h) as usize);
    for y in 0..h {
        raw.push(0); // filter: None
        let start = (y * w * 4) as usize;
        raw.extend_from_slice(&rgba[start..start + (w * 4) as usize]);
    }

    // Zlib stream con bloques stored (sin compresión externa)
    let mut zlib = Vec::with_capacity(raw.len() + 64);
    zlib.push(0x78); // CMF
    zlib.push(0x01); // FLG (no dict, FCHECK ok: (0x7801 % 31) == 0)
    let mut pos = 0;
    while pos < raw.len() {
        let end = (pos + 65535).min(raw.len());
        let block = &raw[pos..end];
        let is_final = end == raw.len();
        zlib.push(if is_final { 1 } else { 0 });
        let len = block.len() as u16;
        zlib.extend_from_slice(&len.to_le_bytes());
        zlib.extend_from_slice(&(!len).to_le_bytes());
        zlib.extend_from_slice(block);
        pos = end;
    }
    zlib.extend_from_slice(&adler32(&raw).to_be_bytes());

    let mut png = Vec::with_capacity(zlib.len() + 64);
    png.extend_from_slice(&[137, 80, 78, 71, 13, 10, 26, 10]);

    let mut ihdr = Vec::with_capacity(13);
    ihdr.extend_from_slice(&w.to_be_bytes());
    ihdr.extend_from_slice(&h.to_be_bytes());
    ihdr.extend_from_slice(&[8, 6, 0, 0, 0]); // 8-bit RGBA
    write_png_chunk(&mut png, b"IHDR", &ihdr);
    write_png_chunk(&mut png, b"IDAT", &zlib);
    write_png_chunk(&mut png, b"IEND", &[]);
    png
}

unsafe fn hicon_to_data_url(hicon: HICON) -> Option<String> {
    if hicon.is_null() {
        return None;
    }
    let mut info: ICONINFO = std::mem::zeroed();
    if GetIconInfo(hicon, &mut info) == 0 {
        return None;
    }

    let bmp_handle = info.hbmColor;
    let mask_handle = info.hbmMask;
    let result = (|| -> Option<String> {
        if bmp_handle.is_null() {
            return None;
        }
        let mut bm: BITMAP = std::mem::zeroed();
        if GetObjectW(
            bmp_handle,
            std::mem::size_of::<BITMAP>() as i32,
            (&mut bm as *mut BITMAP).cast(),
        ) == 0
        {
            return None;
        }
        let w = bm.bmWidth.max(1) as u32;
        let h = bm.bmHeight.max(1) as u32;
        if w > 256 || h > 256 {
            return None;
        }

        let hdc = GetDC(std::ptr::null_mut());
        if hdc.is_null() {
            return None;
        }

        let mut bi: BITMAPINFO = std::mem::zeroed();
        bi.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        bi.bmiHeader.biWidth = w as i32;
        bi.bmiHeader.biHeight = -(h as i32); // top-down
        bi.bmiHeader.biPlanes = 1;
        bi.bmiHeader.biBitCount = 32;
        bi.bmiHeader.biCompression = BI_RGB;

        let mut bgra = vec![0u8; (w * h * 4) as usize];
        let got = GetDIBits(
            hdc,
            bmp_handle,
            0,
            h,
            bgra.as_mut_ptr().cast(),
            &mut bi,
            DIB_RGB_COLORS,
        );

        let any_alpha = bgra.chunks_exact(4).any(|p| p[3] != 0);
        let mut mask_bits = Vec::new();
        if !any_alpha && !mask_handle.is_null() {
            mask_bits.resize((w * h * 4) as usize, 0);
            GetDIBits(
                hdc,
                mask_handle,
                0,
                h,
                mask_bits.as_mut_ptr().cast(),
                &mut bi,
                DIB_RGB_COLORS,
            );
        }
        ReleaseDC(std::ptr::null_mut(), hdc);
        if got == 0 {
            return None;
        }

        let mut rgba = vec![0u8; (w * h * 4) as usize];
        for i in 0..(w * h) as usize {
            let p = i * 4;
            rgba[p] = bgra[p + 2];
            rgba[p + 1] = bgra[p + 1];
            rgba[p + 2] = bgra[p];
            rgba[p + 3] = if any_alpha {
                bgra[p + 3]
            } else if !mask_bits.is_empty() && mask_bits[p] != 0 {
                0
            } else {
                255
            };
        }

        let png = encode_rgba_png(w, h, &rgba);
        Some(format!("data:image/png;base64,{}", base64_encode(&png)))
    })();

    if !info.hbmColor.is_null() {
        DeleteObject(info.hbmColor);
    }
    if !info.hbmMask.is_null() {
        DeleteObject(info.hbmMask);
    }
    result
}

/// Extrae el icono grande real de un ejecutable (.exe) y lo devuelve como `data:image/png;base64,...`.
pub fn extract_exe_icon(exe_path: &str) -> Option<String> {
    let key = exe_path.trim().to_lowercase();
    if key.is_empty() {
        return None;
    }
    if let Ok(guard) = cache().lock() {
        if let Some(hit) = guard.get(&key) {
            return hit.clone();
        }
    }
    if !Path::new(exe_path).exists() {
        return None;
    }

    let wpath = wide(exe_path);
    let data_url = unsafe {
        let mut large: HICON = std::ptr::null_mut();
        let extracted = ExtractIconExW(wpath.as_ptr(), 0, &mut large, std::ptr::null_mut(), 1);
        let url = if extracted > 0 && !large.is_null() {
            let u = hicon_to_data_url(large);
            DestroyIcon(large);
            u
        } else {
            let mut shfi: SHFILEINFOW = std::mem::zeroed();
            let res = SHGetFileInfoW(
                wpath.as_ptr(),
                0,
                &mut shfi,
                std::mem::size_of::<SHFILEINFOW>() as u32,
                SHGFI_ICON | SHGFI_LARGEICON,
            );
            if res != 0 && !shfi.hIcon.is_null() {
                let u = hicon_to_data_url(shfi.hIcon);
                DestroyIcon(shfi.hIcon);
                u
            } else {
                None
            }
        };
        url
    };

    if let Ok(mut guard) = cache().lock() {
        guard.insert(key, data_url.clone());
    }
    data_url
}

fn find_newest_exe_in_dir(base: &Path, sub_exe: &str) -> Option<PathBuf> {
    let direct = base.join(sub_exe);
    if direct.exists() {
        return Some(direct);
    }
    let entries = std::fs::read_dir(base).ok()?;
    for entry in entries.flatten() {
        let candidate = entry.path().join(sub_exe);
        if candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

/// Busca la ruta real de instalación de un programa correspondiente a un perfil por defecto.
pub fn find_preset_app_exe(preset_id: &str) -> Option<String> {
    let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into());
    let pf86 =
        std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| "C:\\Program Files (x86)".into());
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();

    let candidates: Vec<PathBuf> = match preset_id {
        "photoshop" => {
            let adobe = Path::new(&pf).join("Adobe");
            if let Ok(entries) = std::fs::read_dir(&adobe) {
                for entry in entries.flatten() {
                    let name = entry.file_name().to_string_lossy().to_lowercase();
                    if name.contains("photoshop") {
                        let exe = entry.path().join("Photoshop.exe");
                        if exe.exists() {
                            return Some(exe.to_string_lossy().to_string());
                        }
                    }
                }
            }
            vec![]
        }
        "obs" => vec![
            PathBuf::from(&pf).join("obs-studio\\bin\\64bit\\obs64.exe"),
            PathBuf::from(&pf86).join("obs-studio\\bin\\64bit\\obs64.exe"),
        ],
        "streamlabs" => vec![
            PathBuf::from(&pf).join("Streamlabs OBS\\Streamlabs OBS.exe"),
            PathBuf::from(&pf).join("Streamlabs Desktop\\Streamlabs Desktop.exe"),
            PathBuf::from(&local).join("Programs\\Streamlabs OBS\\Streamlabs OBS.exe"),
        ],
        "discord" => {
            if let Some(p) = find_newest_exe_in_dir(
                &PathBuf::from(&local).join("Discord"),
                "Discord.exe",
            ) {
                return Some(p.to_string_lossy().to_string());
            }
            vec![PathBuf::from(&local).join("Discord\\Update.exe")]
        }
        "overwolf" => vec![
            PathBuf::from(&pf86).join("Overwolf\\Overwolf.exe"),
            PathBuf::from(&pf).join("Overwolf\\Overwolf.exe"),
        ],
        "navegador" => vec![
            PathBuf::from(&pf).join("Google\\Chrome\\Application\\chrome.exe"),
            PathBuf::from(&pf86).join("Google\\Chrome\\Application\\chrome.exe"),
            PathBuf::from(&pf).join("BraveSoftware\\Brave-Browser\\Application\\brave.exe"),
            PathBuf::from(&pf86).join("Microsoft\\Edge\\Application\\msedge.exe"),
            PathBuf::from(&pf).join("Mozilla Firefox\\firefox.exe"),
        ],
        _ => vec![],
    };

    candidates
        .into_iter()
        .find(|p| p.exists())
        .map(|p| p.to_string_lossy().to_string())
}

/// Devuelve un mapa `preset_id -> data:image/png;base64,...` SOLO para las apps instaladas en el PC.
pub fn preset_icons() -> HashMap<String, String> {
    let mut out = HashMap::new();
    for id in ["photoshop", "obs", "streamlabs", "discord", "overwolf", "navegador"] {
        if let Some(exe) = find_preset_app_exe(id) {
            if let Some(icon) = extract_exe_icon(&exe) {
                out.insert(id.to_string(), icon);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn png_encoder_produces_valid_signature_and_base64() {
        let rgba = [255, 0, 128, 255, 0, 255, 0, 128, 10, 20, 30, 255, 255, 255, 255, 0];
        let png = encode_rgba_png(2, 2, &rgba);
        assert_eq!(&png[..8], &[137, 80, 78, 71, 13, 10, 26, 10]);
        assert!(base64_encode(&png).starts_with("iVBORw0KGgo"));
    }
}

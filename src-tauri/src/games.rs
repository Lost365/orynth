//! Detección automática de juegos en Steam, Epic, Riot, EA, Ubisoft, Battle.net, GOG y Xbox,
//! coincidencia por carpeta de instalación, detección de programas a pantalla completa
//! y monitor de ventana activa.
use crate::{engine::normalize_exe, icons};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    ffi::OsStr,
    fs,
    os::windows::ffi::OsStrExt,
    path::{Path, PathBuf},
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, BOOL, HWND, LPARAM, RECT},
    Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST},
    System::{
        Registry::*,
        Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
        },
    },
    UI::WindowsAndMessaging::*,
};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DetectedGame {
    pub id: String,
    pub name: String,
    pub launcher: String,
    pub install_dir: String,
    pub exe_name: Option<String>,
    pub exe_path: Option<String>,
    pub icon: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OpenWindowInfo {
    pub title: String,
    pub exe_name: String,
    pub exe_path: String,
    pub icon: Option<String>,
}

/// IDs de Steam que NO son juegos (herramientas, fondos animados, redistribuibles, etc.).
const STEAM_EXCLUDED_APPIDS: &[&str] = &[
    "228980",  // Steamworks Common Redistributables
    "250820",  // SteamVR
    "431960",  // Wallpaper Engine
    "629520",  // Soundpad
    "993090",  // Lossless Scaling
    "1070560", // Steam Linux Runtime
    "1391110", // Steam Linux Runtime - Soldier
    "1628350", // Steam Linux Runtime - Sniper
    "1493710", // Proton Experimental
    "1905180", // OBS Studio (Steam)
    "365670",  // Blender
    "1205520", // Virtual Desktop Streamer
    "413080",  // Steam Controller Configs
];

const EXCLUDED_STEAM_NAME_PARTS: &[&str] = &[
    "wallpaper engine",
    "steamworks common redistributables",
    "steamvr",
    "redistributable",
    "soundpad",
    "lossless scaling",
    "proton",
    "steam linux runtime",
    "obs studio",
    "blender",
    "shader cache",
    "dedicated server",
];

fn is_excluded_steam_app(appid: &str, name: &str) -> bool {
    if STEAM_EXCLUDED_APPIDS.contains(&appid) {
        return true;
    }
    let lower = name.to_lowercase();
    EXCLUDED_STEAM_NAME_PARTS.iter().any(|p| lower.contains(p))
}

fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(Some(0)).collect()
}

fn read_reg_string(root: HKEY, subkey: &str, value_name: &str) -> Option<String> {
    unsafe {
        let mut hkey: HKEY = std::ptr::null_mut();
        let sk = wide(subkey);
        if RegOpenKeyExW(root, sk.as_ptr(), 0, KEY_READ, &mut hkey) != 0 {
            return None;
        }
        let vn = wide(value_name);
        let mut buf = [0u16; 1024];
        let mut size = (buf.len() * 2) as u32;
        let mut kind = 0u32;
        let res = RegQueryValueExW(
            hkey,
            vn.as_ptr(),
            std::ptr::null_mut(),
            &mut kind,
            buf.as_mut_ptr().cast(),
            &mut size,
        );
        RegCloseKey(hkey);
        if res != 0 || size < 2 {
            return None;
        }
        let len = (size as usize / 2).saturating_sub(1);
        let s = String::from_utf16_lossy(&buf[..len])
            .trim_end_matches('\0')
            .to_string();
        if s.is_empty() {
            None
        } else {
            Some(s)
        }
    }
}

fn list_reg_subkeys(root: HKEY, subkey: &str) -> Vec<String> {
    let mut out = Vec::new();
    unsafe {
        let mut hkey: HKEY = std::ptr::null_mut();
        let sk = wide(subkey);
        if RegOpenKeyExW(root, sk.as_ptr(), 0, KEY_READ, &mut hkey) != 0 {
            return out;
        }
        let mut idx = 0u32;
        loop {
            let mut buf = [0u16; 512];
            let mut len = buf.len() as u32;
            let res = RegEnumKeyExW(
                hkey,
                idx,
                buf.as_mut_ptr(),
                &mut len,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            );
            if res != 0 {
                break;
            }
            out.push(String::from_utf16_lossy(&buf[..len as usize]));
            idx += 1;
        }
        RegCloseKey(hkey);
    }
    out
}

fn normalize_dir(path: &str) -> String {
    path.trim()
        .trim_matches('"')
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

/// Comprueba si la ruta de un ejecutable está dentro de la carpeta de instalación del juego.
pub fn exe_matches_install_dir(exe_path: &str, install_dir: &str) -> bool {
    let exe = normalize_dir(exe_path);
    let dir = normalize_dir(install_dir);
    if exe.is_empty() || dir.is_empty() {
        return false;
    }
    if exe == dir {
        return true;
    }
    exe.starts_with(&format!("{dir}\\"))
}

fn is_helper_exe(name: &str) -> bool {
    let l = name.to_lowercase();
    [
        "unins",
        "crash",
        "redist",
        "vcredist",
        "dxsetup",
        "cleanup",
        "report",
        "setup",
        "install",
        "updater",
        "cefprocess",
        "unitycrashhandler",
        "easyanticheat",
        "battleye",
        "beservice",
    ]
    .iter()
    .any(|bad| l.contains(bad))
}

/// Solo se usa para elegir un icono representativo de la carpeta del juego (NO para adivinar el matching).
fn pick_icon_exe(dir: &Path, depth: u8) -> Option<PathBuf> {
    if depth > 2 || !dir.is_dir() {
        return None;
    }
    let mut best: Option<(u64, PathBuf)> = None;
    let Ok(entries) = fs::read_dir(dir) else {
        return None;
    };
    let mut subdirs = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
                if ext.eq_ignore_ascii_case("exe") {
                    let fname = path.file_name().unwrap_or_default().to_string_lossy();
                    if !is_helper_exe(&fname) {
                        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
                        if best.as_ref().map(|(s, _)| size > *s).unwrap_or(true) {
                            best = Some((size, path));
                        }
                    }
                }
            }
        } else if path.is_dir() && depth < 2 {
            let name = path.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
            if name == "bin" || name == "binaries" || name == "win64" || name == "game" || depth == 0 {
                subdirs.push(path);
            }
        }
    }
    if let Some((_, p)) = best {
        return Some(p);
    }
    for sub in subdirs.into_iter().take(6) {
        if let Some(p) = pick_icon_exe(&sub, depth + 1) {
            return Some(p);
        }
    }
    None
}

fn build_game(
    id: String,
    name: String,
    launcher: &str,
    install_dir: PathBuf,
    explicit_exe: Option<PathBuf>,
) -> DetectedGame {
    let dir_str = install_dir.to_string_lossy().trim_end_matches(['\\', '/']).to_string();
    let icon_exe = explicit_exe
        .filter(|p| p.exists())
        .or_else(|| pick_icon_exe(&install_dir, 0));
    let exe_path = icon_exe.as_ref().map(|p| p.to_string_lossy().to_string());
    let exe_name = icon_exe
        .as_ref()
        .and_then(|p| p.file_name())
        .map(|n| n.to_string_lossy().to_lowercase());
    let icon = exe_path.as_deref().and_then(icons::extract_exe_icon);
    DetectedGame {
        id,
        name,
        launcher: launcher.to_string(),
        install_dir: dir_str,
        exe_name,
        exe_path,
        icon,
    }
}

/// Parsea valores clave `"key" "value"` de archivos VDF/ACF simples de Steam.
pub fn parse_vdf_value(content: &str, key: &str) -> Option<String> {
    let target = format!("\"{}\"", key.to_lowercase());
    for line in content.lines() {
        let lower = line.to_lowercase();
        let Some(pos) = lower.find(&target) else {
            continue;
        };
        let rest = line[pos + target.len()..].trim();
        if let Some(stripped) = rest.strip_prefix('"') {
            let mut out = String::new();
            let mut chars = stripped.chars();
            while let Some(c) = chars.next() {
                if c == '\\' {
                    if let Some(next) = chars.next() {
                        out.push(next);
                    }
                } else if c == '"' {
                    return Some(out);
                } else {
                    out.push(c);
                }
            }
        }
    }
    None
}

pub fn parse_steam_library_paths(vdf_content: &str) -> Vec<String> {
    let mut paths = Vec::new();
    for line in vdf_content.lines() {
        if let Some(p) = parse_vdf_value(line, "path") {
            if !paths.contains(&p) {
                paths.push(p);
            }
        }
    }
    paths
}

fn scan_steam(out: &mut Vec<DetectedGame>) {
    let Some(root) = read_reg_string(
        HKEY_LOCAL_MACHINE,
        "SOFTWARE\\WOW6432Node\\Valve\\Steam",
        "InstallPath",
    )
    .or_else(|| read_reg_string(HKEY_LOCAL_MACHINE, "SOFTWARE\\Valve\\Steam", "InstallPath"))
    .or_else(|| read_reg_string(HKEY_CURRENT_USER, "Software\\Valve\\Steam", "SteamPath"))
    else {
        return;
    };

    let mut libs = vec![root.clone()];
    let vdf_path = Path::new(&root).join("steamapps\\libraryfolders.vdf");
    if let Ok(text) = fs::read_to_string(&vdf_path) {
        for p in parse_steam_library_paths(&text) {
            if !libs.iter().any(|x| x.eq_ignore_ascii_case(&p)) {
                libs.push(p);
            }
        }
    }

    for lib in libs {
        let apps_dir = Path::new(&lib).join("steamapps");
        let Ok(entries) = fs::read_dir(&apps_dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().to_string();
            if !fname.starts_with("appmanifest_") || !fname.ends_with(".acf") {
                continue;
            }
            let Ok(acf) = fs::read_to_string(entry.path()) else {
                continue;
            };
            let Some(appid) = parse_vdf_value(&acf, "appid") else {
                continue;
            };
            let Some(name) = parse_vdf_value(&acf, "name") else {
                continue;
            };
            let Some(installdir) = parse_vdf_value(&acf, "installdir") else {
                continue;
            };
            if is_excluded_steam_app(&appid, &name) {
                continue;
            }
            let dir = apps_dir.join("common").join(&installdir);
            if !dir.is_dir() {
                continue;
            }
            out.push(build_game(format!("steam:{appid}"), name, "Steam", dir, None));
        }
    }
}

pub fn parse_epic_manifest(json_text: &str) -> Option<(String, String, PathBuf, Option<PathBuf>)> {
    let v: serde_json::Value = serde_json::from_str(json_text).ok()?;
    let app = v.get("AppName")?.as_str()?.to_string();
    let name = v.get("DisplayName")?.as_str()?.to_string();
    let loc = v.get("InstallLocation")?.as_str()?;
    let install_dir = PathBuf::from(loc);
    let exe = v
        .get("LaunchExecutable")
        .and_then(|x| x.as_str())
        .filter(|s| !s.is_empty())
        .map(|rel| install_dir.join(rel));
    Some((app, name, install_dir, exe))
}

fn scan_epic(out: &mut Vec<DetectedGame>) {
    let dir = Path::new("C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests");
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.extension().and_then(|e| e.to_str()) != Some("item") {
            continue;
        }
        let Ok(text) = fs::read_to_string(&p) else {
            continue;
        };
        if let Some((app, name, install_dir, exe)) = parse_epic_manifest(&text) {
            if install_dir.is_dir() {
                out.push(build_game(format!("epic:{app}"), name, "Epic", install_dir, exe));
            }
        }
    }
}

fn scan_riot(out: &mut Vec<DetectedGame>) {
    let meta_dir = Path::new("C:\\ProgramData\\Riot Games\\Metadata");
    if let Ok(entries) = fs::read_dir(meta_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_dir() {
                continue;
            }
            let Ok(files) = fs::read_dir(&p) else {
                continue;
            };
            for f in files.flatten() {
                let fp = f.path();
                let fname = f.file_name().to_string_lossy().to_string();
                if !fname.ends_with(".product_settings.yaml") {
                    continue;
                }
                let Ok(yaml) = fs::read_to_string(&fp) else {
                    continue;
                };
                if let Some(line) = yaml
                    .lines()
                    .find(|l| l.trim_start().starts_with("product_install_full_path:"))
                {
                    let val = line
                        .split_once(':')
                        .map(|(_, v)| v.trim().trim_matches('"'))
                        .unwrap_or("");
                    if !val.is_empty() {
                        let dir = PathBuf::from(val);
                        if dir.is_dir() {
                            let label = dir
                                .file_name()
                                .unwrap_or_default()
                                .to_string_lossy()
                                .replace("live", "")
                                .trim()
                                .to_string();
                            let title = if label.is_empty() {
                                entry.file_name().to_string_lossy().to_string()
                            } else {
                                label
                            };
                            let id = format!("riot:{}", normalize_dir(val));
                            out.push(build_game(id, title, "Riot", dir, None));
                        }
                    }
                }
            }
        }
    }
}

fn scan_ea(out: &mut Vec<DetectedGame>) {
    for root_key in [
        "SOFTWARE\\WOW6432Node\\EA Games",
        "SOFTWARE\\EA Games",
    ] {
        for sub in list_reg_subkeys(HKEY_LOCAL_MACHINE, root_key) {
            let full = format!("{root_key}\\{sub}");
            if let Some(dir_str) = read_reg_string(HKEY_LOCAL_MACHINE, &full, "Install Dir") {
                let dir = PathBuf::from(&dir_str);
                if dir.is_dir() {
                    let name = read_reg_string(HKEY_LOCAL_MACHINE, &full, "DisplayName")
                        .unwrap_or(sub.clone());
                    out.push(build_game(format!("ea:{sub}"), name, "EA", dir, None));
                }
            }
        }
    }
}

fn scan_ubisoft(out: &mut Vec<DetectedGame>) {
    let base = "SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs";
    for sub in list_reg_subkeys(HKEY_LOCAL_MACHINE, base) {
        let full = format!("{base}\\{sub}");
        if let Some(dir_str) = read_reg_string(HKEY_LOCAL_MACHINE, &full, "InstallDir") {
            let dir = PathBuf::from(&dir_str);
            if dir.is_dir() {
                let name = dir
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| format!("Ubisoft {sub}"));
                out.push(build_game(format!("ubisoft:{sub}"), name, "Ubisoft", dir, None));
            }
        }
    }
}

fn scan_battlenet(out: &mut Vec<DetectedGame>) {
    for root in [
        "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
        "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
    ] {
        for sub in list_reg_subkeys(HKEY_LOCAL_MACHINE, root) {
            let full = format!("{root}\\{sub}");
            let publisher = read_reg_string(HKEY_LOCAL_MACHINE, &full, "Publisher")
                .unwrap_or_default()
                .to_lowercase();
            if !publisher.contains("blizzard") && !publisher.contains("activision") {
                continue;
            }
            let Some(name) = read_reg_string(HKEY_LOCAL_MACHINE, &full, "DisplayName") else {
                continue;
            };
            if name.to_lowercase().contains("battle.net") {
                continue;
            }
            let Some(loc) = read_reg_string(HKEY_LOCAL_MACHINE, &full, "InstallLocation") else {
                continue;
            };
            let dir = PathBuf::from(&loc);
            if dir.is_dir() {
                out.push(build_game(format!("bnet:{sub}"), name, "Battle.net", dir, None));
            }
        }
    }
}

fn scan_gog(out: &mut Vec<DetectedGame>) {
    let base = "SOFTWARE\\WOW6432Node\\GOG.com\\Games";
    for sub in list_reg_subkeys(HKEY_LOCAL_MACHINE, base) {
        let full = format!("{base}\\{sub}");
        let Some(dir_str) = read_reg_string(HKEY_LOCAL_MACHINE, &full, "path") else {
            continue;
        };
        let dir = PathBuf::from(&dir_str);
        if !dir.is_dir() {
            continue;
        }
        let name = read_reg_string(HKEY_LOCAL_MACHINE, &full, "gameName").unwrap_or(sub.clone());
        let exe = read_reg_string(HKEY_LOCAL_MACHINE, &full, "exe").map(PathBuf::from);
        out.push(build_game(format!("gog:{sub}"), name, "GOG", dir, exe));
    }
}

fn scan_xbox(out: &mut Vec<DetectedGame>) {
    for drive in ['C', 'D', 'E', 'F', 'G'] {
        let root = PathBuf::from(format!("{drive}:\\XboxGames"));
        let Ok(entries) = fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let dir = entry.path();
            if !dir.is_dir() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            let content = dir.join("Content");
            let use_dir = if content.is_dir() { content } else { dir };
            out.push(build_game(
                format!("xbox:{}", normalize_dir(&use_dir.to_string_lossy())),
                name,
                "Xbox",
                use_dir,
                None,
            ));
        }
    }
}

/// Escanea todos los launchers soportados y elimina duplicados por carpeta de instalación.
pub fn detect_all_games() -> Vec<DetectedGame> {
    let mut raw = Vec::new();
    scan_steam(&mut raw);
    scan_epic(&mut raw);
    scan_riot(&mut raw);
    scan_ea(&mut raw);
    scan_ubisoft(&mut raw);
    scan_battlenet(&mut raw);
    scan_gog(&mut raw);
    scan_xbox(&mut raw);

    let mut seen_dirs = HashSet::new();
    let mut out = Vec::new();
    for game in raw {
        let key = normalize_dir(&game.install_dir);
        if seen_dirs.insert(key) {
            out.push(game);
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

pub fn hwnd_exe_path(hwnd: HWND) -> Option<String> {
    unsafe {
        if hwnd.is_null() {
            return None;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 {
            return None;
        }
        let proc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if proc.is_null() {
            return None;
        }
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(proc, 0, buf.as_mut_ptr(), &mut len);
        CloseHandle(proc);
        if ok == 0 || len == 0 {
            return None;
        }
        Some(String::from_utf16_lossy(&buf[..len as usize]))
    }
}

pub fn foreground_window_info() -> Option<(HWND, String, String, bool)> {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return None;
        }
        let exe_path = hwnd_exe_path(hwnd)?;
        let exe_name = normalize_exe(&exe_path)?;

        let mut wr: RECT = std::mem::zeroed();
        let got_rect = GetWindowRect(hwnd, &mut wr) != 0;
        let mut is_fullscreen = false;
        if got_rect {
            let mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
            let mut mi: MONITORINFO = std::mem::zeroed();
            mi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
            if GetMonitorInfoW(mon, &mut mi) != 0 {
                let mr = mi.rcMonitor;
                let w_ok = (wr.right - wr.left) >= (mr.right - mr.left) - 4;
                let h_ok = (wr.bottom - wr.top) >= (mr.bottom - mr.top) - 4;
                is_fullscreen = w_ok && h_ok;
            }
        }
        Some((hwnd, exe_name, exe_path, is_fullscreen))
    }
}

/// Procesos del sistema o navegadores que nunca deben disparar "¿Es un juego?".
pub fn is_known_non_game(exe_name: &str) -> bool {
    let l = exe_name.to_lowercase();
    [
        "explorer.exe",
        "searchhost.exe",
        "shellexperiencehost.exe",
        "startmenuexperiencehost.exe",
        "applicationframehost.exe",
        "taskmgr.exe",
        "dwm.exe",
        "lockapp.exe",
        "orynth.exe",
        "chrome.exe",
        "msedge.exe",
        "brave.exe",
        "firefox.exe",
        "opera.exe",
        "code.exe",
        "windowsterminal.exe",
        "cmd.exe",
        "powershell.exe",
        "discord.exe",
        "obs64.exe",
        "steam.exe",
        "steamwebhelper.exe",
        "epicgameslauncher.exe",
        "battle.net.exe",
        "galaxyclient.exe",
        "upc.exe",
        "eadesktop.exe",
        "spotify.exe",
        "photoshop.exe",
        "vlc.exe",
        "mpv.exe",
    ]
    .contains(&l.as_str())
}

/// Lista ventanas visibles abiertas para "Añadir desde programas abiertos".
pub fn list_open_windows() -> Vec<OpenWindowInfo> {
    struct Ctx {
        seen: HashSet<String>,
        out: Vec<OpenWindowInfo>,
    }

    unsafe extern "system" fn enum_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        let title_len = GetWindowTextLengthW(hwnd);
        if title_len <= 0 {
            return 1;
        }
        let mut buf = vec![0u16; (title_len + 1) as usize];
        let got = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if got <= 0 {
            return 1;
        }
        let title = String::from_utf16_lossy(&buf[..got as usize])
            .trim()
            .to_string();
        if title.is_empty() {
            return 1;
        }
        let Some(exe_path) = hwnd_exe_path(hwnd) else {
            return 1;
        };
        let Some(exe_name) = normalize_exe(&exe_path) else {
            return 1;
        };
        if exe_name == "orynth.exe" || exe_name == "explorer.exe" {
            return 1;
        }
        let ctx = &mut *(lparam as *mut Ctx);
        if ctx.seen.insert(exe_name.clone()) {
            let icon = icons::extract_exe_icon(&exe_path);
            ctx.out.push(OpenWindowInfo {
                title,
                exe_name,
                exe_path,
                icon,
            });
        }
        1
    }

    let mut ctx = Ctx {
        seen: HashSet::new(),
        out: Vec::new(),
    };
    unsafe {
        EnumWindows(Some(enum_cb), (&mut ctx as *mut Ctx) as LPARAM);
    }
    ctx.out.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    ctx.out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steam_vdf_and_acf_parsing() {
        let vdf = r#""libraryfolders"
        {
            "0" { "path" "C:\\Program Files (x86)\\Steam" }
            "1" { "path" "D:\\SteamLibrary" }
        }"#;
        let libs = parse_steam_library_paths(vdf);
        assert_eq!(libs.len(), 2);
        assert_eq!(libs[1], "D:\\SteamLibrary");

        let acf = r#""AppState" {
            "appid" "730"
            "name" "Counter-Strike 2"
            "installdir" "Counter-Strike Global Offensive"
        }"#;
        assert_eq!(parse_vdf_value(acf, "appid").as_deref(), Some("730"));
        assert_eq!(parse_vdf_value(acf, "name").as_deref(), Some("Counter-Strike 2"));
        assert!(is_excluded_steam_app("431960", "Wallpaper Engine"));
        assert!(!is_excluded_steam_app("730", "Counter-Strike 2"));
    }

    #[test]
    fn epic_manifest_parsing_and_folder_matching() {
        let json = r#"{
            "AppName": "Fortnite",
            "DisplayName": "Fortnite",
            "InstallLocation": "D:\\Epic Games\\Fortnite",
            "LaunchExecutable": "FortniteGame/Binaries/Win64/FortniteLauncher.exe"
        }"#;
        let (app, name, dir, exe) = parse_epic_manifest(json).unwrap();
        assert_eq!(app, "Fortnite");
        assert_eq!(name, "Fortnite");
        assert_eq!(dir, PathBuf::from("D:\\Epic Games\\Fortnite"));
        assert!(exe.is_some());

        assert!(exe_matches_install_dir(
            "D:\\Epic Games\\Fortnite\\FortniteGame\\Binaries\\Win64\\FortniteClient-Win64-Shipping.exe",
            "D:\\Epic Games\\Fortnite"
        ));
        assert!(!exe_matches_install_dir(
            "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
            "D:\\Epic Games\\Fortnite"
        ));
    }
}

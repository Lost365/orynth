//! Servidor temporal en la red local: solo vive mientras se espera la foto.
use std::{fs, io::Read, net::UdpSocket, sync::atomic::{AtomicU64, Ordering}, thread, time::{Duration, Instant}};
use tauri::{AppHandle, Emitter, Manager};
use tiny_http::{Header, Method, Response, Server};

static SESSION: AtomicU64 = AtomicU64::new(0);
const PAGE: &str = include_str!("phone.html");
const LIMIT: u64 = 4_000_000;

fn random_hex() -> Result<String, String> {
    let mut b = [0u8; 16];
    getrandom::getrandom(&mut b).map_err(|e| e.to_string())?;
    Ok(b.iter().map(|x| format!("{x:02x}")).collect())
}

/// ID estable de esta instalación (un usuario de Windows).
fn user_id(app: &AppHandle) -> Result<String, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    let path = dir.join("user_id.txt");
    if let Ok(id) = fs::read_to_string(&path) { return Ok(id); }
    let id = random_hex()?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(path, &id).map_err(|e| e.to_string())?;
    Ok(id)
}

/// Devuelve (url, qr_svg).
#[tauri::command]
pub fn start_scan(app: AppHandle) -> Result<(String, String), String> {
    let sock = UdpSocket::bind("0.0.0.0:0").map_err(|e| e.to_string())?;
    sock.connect("8.8.8.8:80").map_err(|_| "Conecta el PC a una red".to_string())?;
    let ip = sock.local_addr().map_err(|e| e.to_string())?.ip();
    let server = Server::http((ip, 0)).map_err(|e| e.to_string())?;
    let port = server.server_addr().to_ip().ok_or("sin puerto")?.port();
    let path = format!("/{}/{}", user_id(&app)?, random_hex()?); // token de un solo uso
    let url = format!("http://{ip}:{port}{path}");
    let qr = qrcode::QrCode::new(&url).map_err(|e| e.to_string())?
        .render::<qrcode::render::svg::Color>().min_dimensions(220, 220).build();
    let mine = SESSION.fetch_add(1, Ordering::SeqCst) + 1;

    thread::spawn(move || {
        let end = Instant::now() + Duration::from_secs(300);
        while Instant::now() < end && SESSION.load(Ordering::SeqCst) == mine {
            let Ok(Some(mut req)) = server.recv_timeout(Duration::from_millis(500)) else { continue };
            if req.url() != path {
                let _ = req.respond(Response::empty(404));
            } else if *req.method() == Method::Get {
                let h = Header::from_bytes("Content-Type", "text/html; charset=utf-8").unwrap();
                let _ = req.respond(Response::from_string(PAGE).with_header(h));
            } else {
                let mut body = String::new();
                let ok = req.as_reader().take(LIMIT).read_to_string(&mut body).is_ok()
                    && body.starts_with("data:image/jpeg;base64,");
                let _ = req.respond(Response::empty(if ok { 200 } else { 400 }));
                if ok {
                    let _ = app.emit("photo", body);
                    break;
                }
            }
        }
    });
    Ok((url, qr))
}

#[tauri::command]
pub fn stop_scan() {
    SESSION.fetch_add(1, Ordering::SeqCst);
}

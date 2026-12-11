//! Pantheon 3D: the web edition in a native window, through wisp and its wisp-webview
//! add-on (WebKitGTK on Linux, WebView2 on Windows). The HTTP backend runs inside this
//! process, so closing the window is the whole lifecycle. No browser is ever involved.
//!
//! Environment:
//!   PANTHEON_START_URL  page to open: full URL, or a path/query for the local server
//!   PANTHEON_PORT       preferred backend port (default 8090; 0 lets the system pick)
//!   PANTHEON_QA=1       enable the test hooks in the backend, only for exactly 1 (see serve.rs)
//!   PANTHEON_WEBVIEW_DATA  where WebKit keeps its data (default: webview-data beside the
//!                       binary, or ~/.local/share/pantheon/webview-data for an installed package)
//!   WEBKIT_DMABUF_RENDERER_FORCE_SHM  set by this app on NVIDIA unless you set it, or
//!                       WEBKIT_DISABLE_DMABUF_RENDERER, yourself
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};

use wisp::prelude::*;
use wisp_webview::{same_origin, scheme, Event, Webview, WebviewOptions};

/// The program name, which desktops match to the launcher, and the fallback page's scheme.
const APP_ID: &str = "pantheon-3d";

/// The page shown when the backend could not start.
static SHELL: scheme::Files = &[("index.html", include_bytes!("../shell/index.html"))];

/// On the NVIDIA driver, WebKitGTK can't hand frames over as GPU buffers: on Wayland it
/// dies with "Error 71", and under X11 it logs "Failed to create GBM buffer" and leaves
/// the window blank. Its shared-memory handover works on both. It also ran at 55-62 fps
/// on Wayland, where WEBKIT_DISABLE_DMABUF_RENDERER=1 gave 40-48. Other drivers keep
/// WebKit's defaults. Runs before any thread exists; a value set by the user wins.
fn prepare_webkit_env() {
    let nvidia = Path::new("/proc/driver/nvidia/version").exists();
    let user_chose = std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_some()
        || std::env::var_os("WEBKIT_DMABUF_RENDERER_FORCE_SHM").is_some();
    if nvidia && !user_chose {
        std::env::set_var("WEBKIT_DMABUF_RENDERER_FORCE_SHM", "1");
    }
}

fn start_url(port: u16) -> String {
    let base = format!("http://127.0.0.1:{port}");
    match std::env::var("PANTHEON_START_URL") {
        Ok(u) if u.starts_with("http://") || u.starts_with("https://") => u,
        Ok(u) if u.starts_with('/') => format!("{base}{u}"),
        Ok(u) if !u.is_empty() => format!("{base}/{u}"),
        _ => format!("{base}/"),
    }
}

/// WebKit's data (the first-run flag, its cache). A checkout or an unpacked folder keeps it
/// beside the binary with the datasets, so removing the folder leaves nothing in the home
/// folder. An installed package can't write beside its binary, so it uses the user's data
/// folder, as its downloads do.
fn webview_data_dir() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os("PANTHEON_WEBVIEW_DATA") {
        return Some(dir.into());
    }
    if pantheon::data::installed() {
        return Some(pantheon::data::user_data_dir()?.join("webview-data"));
    }
    Some(std::env::current_exe().ok()?.parent()?.join("webview-data"))
}

/// The Tauri build kept the page's storage straight in the data folder; wisp-webview keeps
/// it in `data/` inside it. Copy it over once, while nothing has it open, so the first-run
/// hint stays dismissed.
fn carry_over_storage(dir: &Path) {
    let (old, new) = (dir.join("localstorage"), dir.join("data/localstorage"));
    if new.exists() || !old.is_dir() {
        return;
    }
    let copy = || -> std::io::Result<()> {
        std::fs::create_dir_all(&new)?;
        for entry in std::fs::read_dir(&old)? {
            let entry = entry?;
            if entry.file_type()?.is_file() {
                std::fs::copy(entry.path(), new.join(entry.file_name()))?;
            }
        }
        Ok(())
    };
    if let Err(e) = copy() {
        eprintln!("Pantheon 3D: could not carry over the page's storage: {e}");
    }
}

/// `text` with everything but unreserved characters percent-encoded, for a URL fragment.
fn fragment(text: &str) -> String {
    text.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

struct Atlas {
    /// The page to open: the backend's, or the fallback page with the reason it failed.
    url: String,
    web: Option<Webview>,
}

impl App for Atlas {
    type Message = Event;

    fn init(&mut self, cx: &mut Ctx<Event>) {
        let mut options = WebviewOptions::new("Pantheon 3D", self.url.clone())
            .size(1600.0, 950.0)
            .min_size(900.0, 600.0)
            .app_id(APP_ID)
            .scheme(
                APP_ID,
                scheme::serve(
                    SHELL,
                    Some(
                        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
                    ),
                ),
            );
        match webview_data_dir() {
            Some(dir) => {
                carry_over_storage(&dir);
                options = options.data_dir(dir);
            }
            None => options = options.incognito(true),
        }
        // The window stays on the page it opened with: the backend, or the fallback page.
        let (page, shell) = (self.url.clone(), scheme::origin(APP_ID));
        let allow = move |url: &str| same_origin(url, &page) || same_origin(url, &shell);
        match Webview::open(options, allow, cx.proxy(), |event| event) {
            Ok(web) => self.web = Some(web),
            Err(e) => {
                eprintln!("Pantheon 3D window failed: {e}");
                cx.quit();
            }
        }
    }

    /// The webview is the only window.
    fn view(&self, _window: WindowId) -> Element<Event> {
        text("").into()
    }

    fn update(&mut self, event: Event, cx: &mut Ctx<Event>) {
        match event {
            Event::CloseRequested => {
                if let Some(web) = &mut self.web {
                    web.close();
                }
            }
            Event::Closed => cx.quit(),
            Event::Failed(why) => eprintln!("Pantheon 3D: the web engine: {why}"),
            Event::Blocked { url } => {
                eprintln!("Pantheon 3D: kept the window from leaving for {url}")
            }
            _ => {}
        }
    }
}

fn main() {
    prepare_webkit_env();
    let port_req = std::env::var("PANTHEON_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8090);
    let url = match pantheon::serve::spawn_background(port_req) {
        Ok(port) => start_url(port),
        Err(e) => {
            eprintln!("Pantheon 3D backend failed: {e:#}");
            scheme::url(APP_ID, &format!("/#{}", fragment(&format!("{e:#}"))))
        }
    };
    if let Err(e) = wisp::run_until_quit(Atlas { url, web: None }) {
        eprintln!("Pantheon 3D window failed: {e}");
        std::process::exit(1);
    }
}

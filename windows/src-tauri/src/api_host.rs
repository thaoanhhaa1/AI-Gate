use std::fs;
use std::time::Duration;

use serde_json::Value;
use tauri::{AppHandle, Manager};

use crate::config;
use crate::process;
use crate::state::AppState;

const API_HOST_PY: &str = include_str!("../resources/api_host.py");

fn set_message(state: &AppState, message: &str) {
    if let Ok(mut runtime) = state.api_host.lock() {
        runtime.message = message.to_string();
    }
}

fn ensure_token() -> Result<String, String> {
    let path = config::token_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        let token = raw.trim();
        if !token.is_empty() {
            return Ok(token.to_string());
        }
    }

    fs::create_dir_all(config::app_data_dir())
        .map_err(|err| format!("Không tạo được thư mục dữ liệu: {err}"))?;
    let token = format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    );
    fs::write(&path, token.as_bytes())
        .map_err(|err| format!("Không ghi được token: {err}"))?;
    Ok(token)
}

pub fn read_token() -> Result<String, String> {
    let raw = fs::read_to_string(config::token_path())
        .map_err(|_| "Chưa có API Host token — bật API Host trước.".to_string())?;
    let token = raw.trim();
    if token.is_empty() {
        Err("API Host token rỗng.".to_string())
    } else {
        Ok(token.to_string())
    }
}

fn tunnel_list_ids(raw: &str) -> Vec<String> {
    let value: Value = match serde_json::from_str(raw) {
        Ok(value) => value,
        Err(_) => return Vec::new(),
    };
    value
        .get("tunnels")
        .and_then(|tunnels| tunnels.as_array())
        .map(|tunnels| {
            tunnels
                .iter()
                .filter_map(|tunnel| {
                    tunnel
                        .get("tunnelId")
                        .and_then(|id| id.as_str())
                        .map(|id| id.to_string())
                })
                .collect()
        })
        .unwrap_or_default()
}

fn tunnel_exists(ids: &[String], tunnel_id: &str) -> bool {
    let prefix = format!("{tunnel_id}.");
    ids.iter()
        .any(|id| id == tunnel_id || id.starts_with(&prefix))
}

fn port_list_has_port(raw: &str, port: u16) -> bool {
    let value: Value = match serde_json::from_str(raw) {
        Ok(value) => value,
        Err(_) => return false,
    };
    value
        .get("ports")
        .and_then(|ports| ports.as_array())
        .map(|ports| {
            ports.iter().any(|item| {
                item.get("portNumber")
                    .and_then(|number| number.as_u64())
                    == Some(port as u64)
            })
        })
        .unwrap_or(false)
}

fn parse_tunnel_url(raw: &str, port: u16) -> Option<String> {
    let value: Value = serde_json::from_str(raw).ok()?;
    let ports = value.get("tunnel")?.get("ports")?.as_array()?;
    for item in ports {
        let number = item.get("portNumber").and_then(|number| number.as_u64());
        if number != Some(port as u64) {
            continue;
        }
        let uri = item.get("portUri").and_then(|uri| uri.as_str())?;
        return Some(uri.trim_end_matches('/').to_string());
    }
    None
}

fn ensure_tunnel(tunnel_id: &str, port: u16) -> Result<(), String> {
    let list = process::run_capture(
        "devtunnel",
        &["list".to_string(), "--json".to_string()],
    )
    .map_err(|err| format!("Chưa cài devtunnel hoặc không chạy được: {err}"))?;
    let ids = tunnel_list_ids(&list);

    if !tunnel_exists(&ids, tunnel_id) {
        if ids.len() >= 10 {
            return Err(
                "devtunnel đã đạt giới hạn 10 tunnel. Xoá bớt 1 tunnel rồi bật lại API Host."
                    .to_string(),
            );
        }

        let _ = process::run_capture(
            "devtunnel",
            &[
                "create".to_string(),
                tunnel_id.to_string(),
                "--allow-anonymous".to_string(),
                "--expiration".to_string(),
                "30d".to_string(),
            ],
        );

        let after = process::run_capture(
            "devtunnel",
            &["list".to_string(), "--json".to_string()],
        )
        .unwrap_or_default();
        if !tunnel_exists(&tunnel_list_ids(&after), tunnel_id) {
            return Err("Không tạo được devtunnel. Kiểm tra devtunnel user login.".to_string());
        }
    } else {
        let _ = process::run_capture(
            "devtunnel",
            &[
                "update".to_string(),
                tunnel_id.to_string(),
                "--expiration".to_string(),
                "30d".to_string(),
            ],
        );
        let _ = process::run_capture(
            "devtunnel",
            &[
                "access".to_string(),
                "create".to_string(),
                tunnel_id.to_string(),
                "--anonymous".to_string(),
            ],
        );
    }

    let ports = process::run_capture(
        "devtunnel",
        &[
            "port".to_string(),
            "list".to_string(),
            tunnel_id.to_string(),
            "--json".to_string(),
        ],
    )
    .unwrap_or_default();

    if !port_list_has_port(&ports, port) {
        let _ = process::run_capture(
            "devtunnel",
            &[
                "port".to_string(),
                "create".to_string(),
                tunnel_id.to_string(),
                "-p".to_string(),
                port.to_string(),
                "--protocol".to_string(),
                "http".to_string(),
            ],
        );
    }

    Ok(())
}

fn kill_devtunnel_for_tunnel(tunnel_id: &str) {
    #[cfg(windows)]
    {
        let safe = tunnel_id.replace('\'', "''");
        let script = format!(
            "Get-CimInstance Win32_Process -Filter \"Name='devtunnel.exe'\" | Where-Object {{ $_.CommandLine -like '*{safe}*' }} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}"
        );
        let _ = process::run_capture(
            "powershell",
            &[
                "-NoProfile".to_string(),
                "-NonInteractive".to_string(),
                "-Command".to_string(),
                script,
            ],
        );
    }
    #[cfg(not(windows))]
    {
        let _ = process::run_capture(
            "pkill",
            &[
                "-f".to_string(),
                format!("devtunnel host {tunnel_id}"),
            ],
        );
    }
}

fn stop_runtime(state: &AppState) {
    if let Ok(mut runtime) = state.api_host.lock() {
        if let Some(mut child) = runtime.server.take() {
            let pid = child.id();
            let _ = child.kill();
            process::kill_tree(pid);
        }
        if let Some(mut child) = runtime.tunnel.take() {
            let pid = child.id();
            let _ = child.kill();
            process::kill_tree(pid);
        }
        runtime.public_url.clear();
    }
}

pub fn start(app: &AppHandle, state: &AppState) -> Result<(), String> {
    set_message(state, "Đang kiểm tra devtunnel…");

    let settings = state
        .settings
        .lock()
        .map_err(|_| "Settings lock bị lỗi.".to_string())?
        .clone();

    let user = match process::run_capture(
        "devtunnel",
        &["user".to_string(), "show".to_string()],
    ) {
        Ok(user) => user,
        Err(err) => {
            let message = format!("Chưa cài devtunnel hoặc không chạy được: {err}");
            set_message(state, &message);
            return Err(message);
        }
    };
    if !user.to_lowercase().contains("logged in") {
        let message = "devtunnel chưa đăng nhập. Chạy: devtunnel user login.".to_string();
        set_message(state, &message);
        return Err(message);
    }

    if let Err(err) = fs::create_dir_all(config::app_data_dir()) {
        let message = format!("Không tạo được thư mục dữ liệu: {err}");
        set_message(state, &message);
        return Err(message);
    }
    if let Err(err) = fs::write(config::api_host_script_path(), API_HOST_PY) {
        let message = format!("Không ghi được api_host.py: {err}");
        set_message(state, &message);
        return Err(message);
    }

    if let Err(err) = ensure_token() {
        set_message(state, &err);
        return Err(err);
    }

    stop_runtime(state);
    process::kill_port(settings.api_host.port);
    kill_devtunnel_for_tunnel(&settings.api_host.tunnel_id);

    set_message(state, "Đang khởi động API Host…");

    let python = if settings.api_host.python.trim().is_empty() {
        "python".to_string()
    } else {
        settings.api_host.python.trim().to_string()
    };
    let args = vec![
        config::api_host_script_path().display().to_string(),
        "--port".to_string(),
        settings.api_host.port.to_string(),
        "--token-file".to_string(),
        config::token_path().display().to_string(),
    ];
    let log_path = config::log_dir().join("api-host.log");
    let server = match process::spawn_logged(&python, &args, &log_path) {
        Ok(server) => server,
        Err(err) => {
            let message = format!("Không chạy được Python API Host: {err}");
            set_message(state, &message);
            return Err(message);
        }
    };

    if let Ok(mut runtime) = state.api_host.lock() {
        runtime.server = Some(server);
        runtime.public_url.clear();
        runtime.message = "Đang khởi động API Host…".to_string();
    }

    if let Err(err) = ensure_tunnel(&settings.api_host.tunnel_id, settings.api_host.port) {
        stop_runtime(state);
        set_message(state, &err);
        return Err(err);
    }

    let tunnel = match process::spawn_logged(
        "devtunnel",
        &[
            "host".to_string(),
            settings.api_host.tunnel_id.clone(),
        ],
        &config::log_dir().join("api-host.log"),
    ) {
        Ok(tunnel) => tunnel,
        Err(err) => {
            let message = format!("Không chạy được devtunnel: {err}");
            stop_runtime(state);
            set_message(state, &message);
            return Err(message);
        }
    };

    if let Ok(mut runtime) = state.api_host.lock() {
        runtime.tunnel = Some(tunnel);
        runtime.message = "Đang chờ public URL…".to_string();
    }

    {
        let mut next = settings.clone();
        next.api_host_enabled = true;
        config::save_settings(&next)?;
        if let Ok(mut current) = state.settings.lock() {
            *current = next;
        }
    }

    let app_handle = app.clone();
    let tunnel_id = settings.api_host.tunnel_id.clone();
    let port = settings.api_host.port;
    std::thread::spawn(move || poll_tunnel_url(app_handle, tunnel_id, port));

    Ok(())
}

pub fn stop(state: &AppState, disable: bool) -> Result<(), String> {
    let settings = state
        .settings
        .lock()
        .map_err(|_| "Settings lock bị lỗi.".to_string())?
        .clone();

    stop_runtime(state);
    process::kill_port(settings.api_host.port);
    kill_devtunnel_for_tunnel(&settings.api_host.tunnel_id);

    if disable {
        let mut next = settings.clone();
        next.api_host_enabled = false;
        config::save_settings(&next)?;
        if let Ok(mut current) = state.settings.lock() {
            *current = next;
        }
    }

    set_message(state, if disable { "Đã tắt" } else { "Đang tắt…" });
    Ok(())
}

fn poll_tunnel_url(app: AppHandle, tunnel_id: String, port: u16) {
    for _ in 0..30 {
        let alive = {
            let state = app.state::<AppState>();
            let app_state = state.inner();
            let mut runtime = match app_state.api_host.lock() {
                Ok(runtime) => runtime,
                Err(_) => return,
            };
            match runtime.tunnel.as_mut() {
                Some(child) => matches!(child.try_wait(), Ok(None)),
                None => false,
            }
        };
        if !alive {
            break;
        }

        std::thread::sleep(Duration::from_secs(1));
        let raw = process::run_capture(
            "devtunnel",
            &[
                "show".to_string(),
                tunnel_id.clone(),
                "--json".to_string(),
            ],
        )
        .unwrap_or_default();

        if let Some(url) = parse_tunnel_url(&raw, port) {
            let state = app.state::<AppState>();
            let app_state = state.inner();
            if let Ok(mut runtime) = app_state.api_host.lock() {
                runtime.public_url = url.clone();
                runtime.message = format!("Public: {url}");
            }
            return;
        }
    }

    let state = app.state::<AppState>();
    let app_state = state.inner();
    if let Ok(mut runtime) = app_state.api_host.lock() {
        if runtime.tunnel.is_some() {
            runtime.message = "DevTunnel chưa lên — kiểm tra log API Host.".to_string();
        }
    }
}

use std::time::Duration;

use tauri::{AppHandle, State};

use crate::api_host;
use crate::config;
use crate::logs;
use crate::models::{Dashboard, Settings};
use crate::process;
use crate::services;
use crate::state::AppState;

#[tauri::command]
pub fn get_dashboard(state: State<'_, AppState>) -> Dashboard {
    services::dashboard(state.inner())
}

#[tauri::command]
pub fn start_service(id: String, state: State<'_, AppState>) -> Result<Dashboard, String> {
    services::start_service(&id, state.inner())?;
    Ok(services::dashboard(state.inner()))
}

#[tauri::command]
pub fn stop_service(id: String, state: State<'_, AppState>) -> Result<Dashboard, String> {
    services::stop_service(&id, state.inner())?;
    Ok(services::dashboard(state.inner()))
}

#[tauri::command]
pub fn start_all(app: AppHandle, state: State<'_, AppState>) -> Result<Dashboard, String> {
    services::start_all(state.inner())?;
    let enabled = state
        .inner()
        .settings
        .lock()
        .map_err(|_| "Settings lock bị lỗi.".to_string())?
        .api_host_enabled;
    if enabled {
        api_host::start(&app, state.inner())?;
    }
    Ok(services::dashboard(state.inner()))
}

#[tauri::command]
pub fn stop_all(state: State<'_, AppState>) -> Result<Dashboard, String> {
    services::stop_all(state.inner());
    api_host::stop(state.inner(), true)?;
    Ok(services::dashboard(state.inner()))
}

#[tauri::command]
pub fn restart_all(app: AppHandle, state: State<'_, AppState>) -> Result<Dashboard, String> {
    let enabled = state
        .inner()
        .settings
        .lock()
        .map_err(|_| "Settings lock bị lỗi.".to_string())?
        .api_host_enabled;

    services::stop_all(state.inner());
    let _ = api_host::stop(state.inner(), false);
    std::thread::sleep(Duration::from_millis(700));
    services::start_all(state.inner())?;
    if enabled {
        api_host::start(&app, state.inner())?;
    }
    Ok(services::dashboard(state.inner()))
}

#[tauri::command]
pub fn start_api_host(app: AppHandle, state: State<'_, AppState>) -> Result<Dashboard, String> {
    api_host::start(&app, state.inner())?;
    Ok(services::dashboard(state.inner()))
}

#[tauri::command]
pub fn stop_api_host(state: State<'_, AppState>) -> Result<Dashboard, String> {
    api_host::stop(state.inner(), true)?;
    Ok(services::dashboard(state.inner()))
}

#[tauri::command]
pub fn get_api_host_token() -> Result<String, String> {
    api_host::read_token()
}

#[tauri::command]
pub fn read_log(id: String, lines: Option<usize>) -> Result<String, String> {
    logs::read_log(&id, lines.unwrap_or(200))
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    state
        .inner()
        .settings
        .lock()
        .map(|settings| settings.clone())
        .map_err(|_| "Settings lock bị lỗi.".to_string())
}

#[tauri::command]
pub fn save_settings(
    settings: Settings,
    state: State<'_, AppState>,
) -> Result<Dashboard, String> {
    config::save_settings(&settings)?;
    if let Ok(mut current) = state.inner().settings.lock() {
        *current = settings;
    }
    Ok(services::dashboard(state.inner()))
}

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("Chỉ hỗ trợ URL http/https.".to_string());
    }

    #[cfg(windows)]
    {
        process::hidden_command("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|err| format!("Không mở được URL: {err}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        process::hidden_command("open")
            .arg(&url)
            .spawn()
            .map_err(|err| format!("Không mở được URL: {err}"))?;
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    {
        process::hidden_command("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|err| format!("Không mở được URL: {err}"))?;
    }

    Ok(())
}

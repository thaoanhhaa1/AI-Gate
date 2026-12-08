use std::fs;
use std::path::PathBuf;

use crate::models::Settings;

fn env_path(key: &str) -> Option<PathBuf> {
    std::env::var_os(key).map(PathBuf::from)
}

pub fn app_data_dir() -> PathBuf {
    if let Some(appdata) = env_path("APPDATA") {
        return appdata.join("AI Gate");
    }
    if let Some(home) = env_path("HOME") {
        return home.join(".ai-gate");
    }
    PathBuf::from(".").join(".ai-gate")
}

pub fn log_dir() -> PathBuf {
    if let Some(local) = env_path("LOCALAPPDATA") {
        return local.join("AI Gate").join("logs");
    }
    app_data_dir().join("logs")
}

pub fn settings_path() -> PathBuf {
    app_data_dir().join("windows-config.json")
}

pub fn token_path() -> PathBuf {
    app_data_dir().join("api-host-token")
}

pub fn api_host_script_path() -> PathBuf {
    app_data_dir().join("api_host.py")
}

pub fn load_settings() -> Settings {
    let path = settings_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(settings) = serde_json::from_str::<Settings>(&raw) {
            return settings;
        }
    }
    let settings = Settings::default();
    let _ = save_settings(&settings);
    settings
}

pub fn save_settings(settings: &Settings) -> Result<(), String> {
    let dir = app_data_dir();
    fs::create_dir_all(&dir).map_err(|err| format!("Không tạo được thư mục cấu hình: {err}"))?;
    let raw = serde_json::to_string_pretty(settings)
        .map_err(|err| format!("Không serialize được settings: {err}"))?;
    fs::write(settings_path(), raw)
        .map_err(|err| format!("Không ghi được settings: {err}"))
}

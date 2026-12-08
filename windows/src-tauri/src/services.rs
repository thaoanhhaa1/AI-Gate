use crate::config;
use crate::models::{ApiHostStatus, Dashboard, ServiceConfig, ServiceStatus, Settings};
use crate::process;
use crate::state::AppState;

fn service_pair<'a>(
    settings: &'a Settings,
    id: &str,
) -> Option<(&'static str, &'a ServiceConfig)> {
    match id {
        "nine_router" => Some(("9Router", &settings.nine_router)),
        "agent_router" => Some(("AgentRouter Proxy", &settings.agent_router)),
        "xingchi" => Some(("Xingchi Compatibility Proxy", &settings.xingchi)),
        _ => None,
    }
}

fn status_for(id: &str, name: &str, config: &ServiceConfig) -> ServiceStatus {
    let running = process::is_port_listening(config.port);
    ServiceStatus {
        id: id.to_string(),
        name: name.to_string(),
        port: config.port,
        running,
        detail: if running {
            format!("Listening · {}", config.health_url)
        } else {
            format!("Stopped · {}", config.health_url)
        },
    }
}

pub fn dashboard(state: &AppState) -> Dashboard {
    let settings = match state.settings.lock() {
        Ok(guard) => guard.clone(),
        Err(_) => Settings::default(),
    };

    let services = vec![
        status_for("nine_router", "9Router", &settings.nine_router),
        status_for("agent_router", "AgentRouter Proxy", &settings.agent_router),
        status_for("xingchi", "Xingchi Compatibility Proxy", &settings.xingchi),
    ];

    let runtime = match state.api_host.lock() {
        Ok(guard) => guard,
        Err(_) => {
            return Dashboard {
                services,
                api_host: ApiHostStatus {
                    enabled: settings.api_host_enabled,
                    running: false,
                    public_url: String::new(),
                    message: "API Host state bị lỗi lock.".to_string(),
                },
                settings_path: config::settings_path().display().to_string(),
                logs_dir: config::log_dir().display().to_string(),
            };
        }
    };

    let running = process::is_port_listening(settings.api_host.port);
    let message = if runtime.message.is_empty() {
        if settings.api_host_enabled {
            "Đang chờ API Host…".to_string()
        } else {
            "Đã tắt".to_string()
        }
    } else {
        runtime.message.clone()
    };

    Dashboard {
        services,
        api_host: ApiHostStatus {
            enabled: settings.api_host_enabled,
            running,
            public_url: runtime.public_url.clone(),
            message,
        },
        settings_path: config::settings_path().display().to_string(),
        logs_dir: config::log_dir().display().to_string(),
    }
}

pub fn start_service(id: &str, state: &AppState) -> Result<(), String> {
    let settings = state
        .settings
        .lock()
        .map_err(|_| "Settings lock bị lỗi.".to_string())?
        .clone();
    let (_, config) = service_pair(&settings, id)
        .ok_or_else(|| format!("Service không hợp lệ: {id}"))?;

    if process::is_port_listening(config.port) {
        return Ok(());
    }

    let log_path = config::log_dir().join(format!("{id}.log"));
    let child = process::spawn_logged(&config.program, &config.args, &log_path)?;
    state
        .children
        .lock()
        .map_err(|_| "Process lock bị lỗi.".to_string())?
        .insert(id.to_string(), child);
    Ok(())
}

pub fn stop_service(id: &str, state: &AppState) -> Result<(), String> {
    let settings = state
        .settings
        .lock()
        .map_err(|_| "Settings lock bị lỗi.".to_string())?
        .clone();
    let (_, config) = service_pair(&settings, id)
        .ok_or_else(|| format!("Service không hợp lệ: {id}"))?;

    if let Some(mut child) = state
        .children
        .lock()
        .map_err(|_| "Process lock bị lỗi.".to_string())?
        .remove(id)
    {
        let pid = child.id();
        let _ = child.kill();
        process::kill_tree(pid);
    }
    process::kill_port(config.port);
    Ok(())
}

pub fn start_all(state: &AppState) -> Result<(), String> {
    let mut errors = Vec::new();
    for id in ["nine_router", "agent_router", "xingchi"] {
        if let Err(err) = start_service(id, state) {
            errors.push(format!("{id}: {err}"));
        }
    }
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors.join(" · "))
    }
}

pub fn stop_all(state: &AppState) {
    for id in ["nine_router", "agent_router", "xingchi"] {
        let _ = stop_service(id, state);
    }
}

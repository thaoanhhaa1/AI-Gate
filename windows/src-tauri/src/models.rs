use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ServiceConfig {
    pub program: String,
    pub args: Vec<String>,
    pub port: u16,
    pub health_url: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ApiHostConfig {
    pub port: u16,
    pub tunnel_id: String,
    pub python: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Settings {
    pub nine_router: ServiceConfig,
    pub agent_router: ServiceConfig,
    pub xingchi: ServiceConfig,
    pub api_host: ApiHostConfig,
    pub api_host_enabled: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            nine_router: ServiceConfig {
                program: "cmd".to_string(),
                args: vec![
                    "/C".to_string(),
                    "npx".to_string(),
                    "-y".to_string(),
                    "9router".to_string(),
                ],
                port: 20128,
                health_url: "http://127.0.0.1:20128/dashboard".to_string(),
            },
            agent_router: ServiceConfig {
                program: "agentrouter-proxy.exe".to_string(),
                args: vec![],
                port: 8318,
                health_url: "http://127.0.0.1:8318/health".to_string(),
            },
            xingchi: ServiceConfig {
                program: "agentrouter-proxy.exe".to_string(),
                args: vec![],
                port: 8320,
                health_url: "http://127.0.0.1:8320/health".to_string(),
            },
            api_host: ApiHostConfig {
                port: 8330,
                tunnel_id: "ai-gate-api-host".to_string(),
                python: "python".to_string(),
            },
            api_host_enabled: false,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct ServiceStatus {
    pub id: String,
    pub name: String,
    pub port: u16,
    pub running: bool,
    pub detail: String,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct ApiHostStatus {
    pub enabled: bool,
    pub running: bool,
    pub public_url: String,
    pub message: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct Dashboard {
    pub services: Vec<ServiceStatus>,
    pub api_host: ApiHostStatus,
    pub settings_path: String,
    pub logs_dir: String,
}

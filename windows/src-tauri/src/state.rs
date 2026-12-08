use std::collections::HashMap;
use std::process::Child;
use std::sync::Mutex;

use crate::models::Settings;

#[derive(Default)]
pub struct ApiHostRuntime {
    pub server: Option<Child>,
    pub tunnel: Option<Child>,
    pub public_url: String,
    pub message: String,
}

pub struct AppState {
    pub settings: Mutex<Settings>,
    pub children: Mutex<HashMap<String, Child>>,
    pub api_host: Mutex<ApiHostRuntime>,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            settings: Mutex::new(Settings::default()),
            children: Mutex::new(HashMap::new()),
            api_host: Mutex::new(ApiHostRuntime::default()),
        }
    }
}

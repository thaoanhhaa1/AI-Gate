mod api_host;
mod commands;
mod config;
mod logs;
mod models;
mod process;
mod services;
mod state;

use tauri::Manager;

use state::AppState;

pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .setup(|app| {
            let settings = config::load_settings();
            {
                let state = app.state::<AppState>();
                let app_state = state.inner();
                if let Ok(mut current) = app_state.settings.lock() {
                    *current = settings.clone();
                }
            }

            if settings.api_host_enabled {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    let state = handle.state::<AppState>();
                    let _ = api_host::start(&handle, state.inner());
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_dashboard,
            commands::start_service,
            commands::stop_service,
            commands::start_all,
            commands::stop_all,
            commands::restart_all,
            commands::start_api_host,
            commands::stop_api_host,
            commands::get_api_host_token,
            commands::read_log,
            commands::get_settings,
            commands::save_settings,
            commands::open_url,
        ])
        .build(tauri::generate_context!())
        .expect("error while building AI Gate")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                let state = app_handle.state::<AppState>();
                services::stop_all(state.inner());
                let _ = api_host::stop(state.inner(), false);
            }
        });
}

import { invoke } from "@tauri-apps/api/core";
import type { Dashboard, ServiceId, Settings } from "../types";

export const api = {
  dashboard: () => invoke<Dashboard>("get_dashboard"),
  startService: (id: ServiceId) => invoke<Dashboard>("start_service", { id }),
  stopService: (id: ServiceId) => invoke<Dashboard>("stop_service", { id }),
  startAll: () => invoke<Dashboard>("start_all"),
  stopAll: () => invoke<Dashboard>("stop_all"),
  restartAll: () => invoke<Dashboard>("restart_all"),
  startApiHost: () => invoke<Dashboard>("start_api_host"),
  stopApiHost: () => invoke<Dashboard>("stop_api_host"),
  apiHostToken: () => invoke<string>("get_api_host_token"),
  readLog: (id: string, lines = 200) => invoke<string>("read_log", { id, lines }),
  settings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<Dashboard>("save_settings", { settings }),
  openUrl: (url: string) => invoke<void>("open_url", { url }),
};

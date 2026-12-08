export type ServiceId = "nine_router" | "agent_router" | "xingchi";

export interface ServiceStatus {
  id: ServiceId;
  name: string;
  port: number;
  running: boolean;
  detail: string;
}

export interface ApiHostStatus {
  enabled: boolean;
  running: boolean;
  public_url: string;
  message: string;
}

export interface Dashboard {
  services: ServiceStatus[];
  api_host: ApiHostStatus;
  settings_path: string;
  logs_dir: string;
}

export interface ServiceConfig {
  program: string;
  args: string[];
  port: number;
  health_url: string;
}

export interface ApiHostConfig {
  port: number;
  tunnel_id: string;
  python: string;
}

export interface Settings {
  nine_router: ServiceConfig;
  agent_router: ServiceConfig;
  xingchi: ServiceConfig;
  api_host: ApiHostConfig;
  api_host_enabled: boolean;
}

export type TabId = "dashboard" | "logs" | "settings";

export type NoticeTone = "ok" | "bad" | "info";

export interface Notice {
  text: string;
  tone: NoticeTone;
}

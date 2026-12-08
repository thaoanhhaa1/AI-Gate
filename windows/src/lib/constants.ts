import type { TabId } from "../types";

export const TABS: Array<{ id: TabId; label: string }> = [
  { id: "dashboard", label: "Overview" },
  { id: "logs", label: "Logs" },
  { id: "settings", label: "Settings" },
];

export const SERVICE_ICONS: Record<string, string> = {
  nine_router: "9R",
  agent_router: "AR",
  xingchi: "XC",
};

export const LOG_TARGETS = [
  { id: "nine_router", label: "9Router" },
  { id: "agent_router", label: "AgentRouter Proxy" },
  { id: "xingchi", label: "Xingchi Proxy" },
  { id: "api_host", label: "API Host" },
];

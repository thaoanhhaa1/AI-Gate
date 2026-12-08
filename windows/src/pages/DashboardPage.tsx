import { ApiHostCard } from "../components/ApiHostCard";
import { ServiceRow } from "../components/ServiceRow";
import type { Dashboard, ServiceId } from "../types";

interface DashboardPageProps {
  dashboard: Dashboard;
  busy: string | null;
  onStart: (id: ServiceId) => void;
  onStop: (id: ServiceId) => void;
  onToggleApiHost: () => void;
  onCopyUrl: () => void;
  onCopyToken: () => void;
  onOpenDashboard: () => void;
}

export function DashboardPage({
  dashboard,
  busy,
  onStart,
  onStop,
  onToggleApiHost,
  onCopyUrl,
  onCopyToken,
  onOpenDashboard,
}: DashboardPageProps) {
  const router = dashboard.services.find((s) => s.id === "nine_router");
  const proxies = dashboard.services.filter((s) => s.id !== "nine_router");
  const activeProxies = proxies.filter((s) => s.running).length;

  return (
    <div className="page-grid">
      <section className="stats-grid">
        <div className="stat-card">
          <span className="stat-label">Gateway</span>
          <strong className={router?.running ? "text-ok" : "text-warn"}>
            {router?.running ? "Online" : "Offline"}
          </strong>
          <span className="stat-sub">127.0.0.1:20128</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Proxies</span>
          <strong className={activeProxies > 0 ? "text-ok" : "text-warn"}>
            {activeProxies}/{proxies.length} active
          </strong>
          <span className="stat-sub">AgentRouter · Xingchi</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">API Host</span>
          <strong
            className={
              dashboard.api_host.running && dashboard.api_host.public_url
                ? "text-ok"
                : dashboard.api_host.enabled
                  ? "text-warn"
                  : "text-muted"
            }
          >
            {dashboard.api_host.enabled
              ? dashboard.api_host.public_url
                ? "Public"
                : "Local"
              : "Off"}
          </strong>
          <span className="stat-sub">devtunnel · port 8330</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head panel-head--row">
          <div>
            <h2>Active Services</h2>
            <p>Start/stop từng service trên Windows.</p>
          </div>
          <button
            className="btn btn--ghost"
            disabled={!router?.running}
            onClick={onOpenDashboard}
          >
            Open 9Router
          </button>
        </div>
        <div className="service-list">
          {dashboard.services.map((service) => (
            <ServiceRow
              key={service.id}
              service={service}
              busy={busy !== null}
              onStart={() => onStart(service.id)}
              onStop={() => onStop(service.id)}
            />
          ))}
        </div>
      </section>

      <ApiHostCard
        status={dashboard.api_host}
        busy={busy !== null}
        onToggle={onToggleApiHost}
        onCopyUrl={onCopyUrl}
        onCopyToken={onCopyToken}
      />

      <section className="panel panel--muted">
        <div className="panel-head">
          <div>
            <h2>Windows notes</h2>
            <p>
              9Router cần Node/npm. Proxies cần file <code>.exe</code> trong Settings.
              API Host cần Python và devtunnel đã đăng nhập.
            </p>
          </div>
        </div>
        <div className="path-grid">
          <div>
            <span>Settings</span>
            <code>{dashboard.settings_path}</code>
          </div>
          <div>
            <span>Logs</span>
            <code>{dashboard.logs_dir}</code>
          </div>
        </div>
      </section>
    </div>
  );
}

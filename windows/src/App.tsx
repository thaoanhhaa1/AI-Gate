import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./lib/api";
import { copyToClipboard } from "./lib/clipboard";
import { TABS } from "./lib/constants";
import { DashboardPage } from "./pages/DashboardPage";
import { LogsPage } from "./pages/LogsPage";
import { SettingsPage } from "./pages/SettingsPage";
import type {
  Dashboard,
  Notice,
  NoticeTone,
  ServiceId,
  Settings,
  TabId,
} from "./types";

export default function App() {
  const [tab, setTab] = useState<TabId>("dashboard");
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [settingsKey, setSettingsKey] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTimer = useRef<number | null>(null);

  const showNotice = useCallback((text: string, tone: NoticeTone = "info") => {
    setNotice({ text, tone });
    if (noticeTimer.current !== null) {
      window.clearTimeout(noticeTimer.current);
    }
    noticeTimer.current = window.setTimeout(() => setNotice(null), 3600);
  }, []);

  useEffect(() => {
    let alive = true;

    async function loadInitial() {
      try {
        const [nextDashboard, nextSettings] = await Promise.all([
          api.dashboard(),
          api.settings(),
        ]);
        if (!alive) return;
        setDashboard(nextDashboard);
        setSettings(nextSettings);
      } catch (err) {
        if (alive) showNotice(String(err), "bad");
      }
    }

    async function pollDashboard() {
      try {
        const next = await api.dashboard();
        if (alive) setDashboard(next);
      } catch {
        // Polling im lặng; lỗi đã hiện ở action hoặc tab Logs.
      }
    }

    loadInitial();
    const timer = window.setInterval(pollDashboard, 2500);
    return () => {
      alive = false;
      window.clearInterval(timer);
      if (noticeTimer.current !== null) {
        window.clearTimeout(noticeTimer.current);
      }
    };
  }, [showNotice]);

  async function runAction(label: string, action: () => Promise<Dashboard>) {
    setBusy(label);
    try {
      const next = await action();
      setDashboard(next);
      showNotice(`${label} · OK`, "ok");
    } catch (err) {
      showNotice(String(err), "bad");
    } finally {
      setBusy(null);
    }
  }

  function startService(id: ServiceId) {
    void runAction(`Start ${id}`, () => api.startService(id));
  }

  function stopService(id: ServiceId) {
    void runAction(`Stop ${id}`, () => api.stopService(id));
  }

  function toggleApiHost() {
    const enabled = dashboard?.api_host.enabled ?? false;
    void runAction(enabled ? "Tắt API Host" : "Bật API Host", () =>
      enabled ? api.stopApiHost() : api.startApiHost(),
    );
  }

  async function copyApiUrl() {
    if (!dashboard?.api_host.public_url) return;
    await copyToClipboard(dashboard.api_host.public_url);
    showNotice("Đã copy public endpoint", "ok");
  }

  async function copyApiToken() {
    try {
      const token = await api.apiHostToken();
      await copyToClipboard(token);
      showNotice("Đã copy API Host token", "ok");
    } catch (err) {
      showNotice(String(err), "bad");
    }
  }

  async function saveSettings(next: Settings) {
    const updated = await api.saveSettings(next);
    setDashboard(updated);
    setSettings(next);
    setSettingsKey((value) => value + 1);
    showNotice("Đã lưu settings", "ok");
  }

  async function openDashboard() {
    try {
      await api.openUrl("http://127.0.0.1:20128/dashboard");
    } catch (err) {
      showNotice(String(err), "bad");
    }
  }

  const router = dashboard?.services.find((item) => item.id === "nine_router");
  const proxies = dashboard?.services.filter((item) => item.id !== "nine_router") ?? [];
  const activeProxies = proxies.filter((item) => item.running).length;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">AI</div>
          <div>
            <h1>AI Gate</h1>
            <p>Windows Control Center</p>
          </div>
        </div>

        <nav className="tabs">
          {TABS.map((item) => (
            <button
              key={item.id}
              className={tab === item.id ? "tab tab--active" : "tab"}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="header-actions">
          <button
            className="btn btn--ghost"
            disabled={busy !== null}
            onClick={() => void runAction("Start All", api.startAll)}
          >
            Start All
          </button>
          <button
            className="btn btn--ghost"
            disabled={busy !== null}
            onClick={() => void runAction("Restart All", api.restartAll)}
          >
            Restart
          </button>
          <button
            className="btn btn--danger"
            disabled={busy !== null}
            onClick={() => void runAction("Stop All", api.stopAll)}
          >
            Stop All
          </button>
        </div>
      </header>

      <div className="summary-strip">
        <span className={router?.running ? "dot dot--ok" : "dot dot--bad"} />
        <span>{router?.running ? "9Router online" : "9Router offline"}</span>
        <span className="summary-sep">·</span>
        <span>
          {activeProxies}/{proxies.length} proxies active
        </span>
        <span className="summary-sep">·</span>
        <span>
          API Host{" "}
          {dashboard?.api_host.enabled
            ? dashboard.api_host.public_url
              ? "public"
              : "local"
            : "off"}
        </span>
        {busy ? <span className="busy-label">{busy}…</span> : null}
      </div>

      <main className="app-main">
        {!dashboard ? (
          <div className="loading">Đang tải trạng thái…</div>
        ) : tab === "dashboard" ? (
          <DashboardPage
            dashboard={dashboard}
            busy={busy}
            onStart={startService}
            onStop={stopService}
            onToggleApiHost={toggleApiHost}
            onCopyUrl={() => void copyApiUrl()}
            onCopyToken={() => void copyApiToken()}
            onOpenDashboard={() => void openDashboard()}
          />
        ) : tab === "logs" ? (
          <LogsPage />
        ) : settings ? (
          <SettingsPage
            key={settingsKey}
            settings={settings}
            settingsPath={dashboard.settings_path}
            onSave={saveSettings}
          />
        ) : (
          <div className="loading">Đang tải settings…</div>
        )}
      </main>

      {notice ? (
        <div className={`toast toast--${notice.tone}`}>{notice.text}</div>
      ) : null}
    </div>
  );
}

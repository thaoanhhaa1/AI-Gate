import { useState } from "react";
import { formatArgs, splitArgs } from "../lib/format";
import type { ServiceConfig, Settings } from "../types";

interface SettingsPageProps {
  settings: Settings;
  settingsPath: string;
  onSave: (settings: Settings) => Promise<void>;
}

interface ServiceFieldsProps {
  label: string;
  value: ServiceConfig;
  onChange: (next: ServiceConfig) => void;
}

function ServiceFields({ label, value, onChange }: ServiceFieldsProps) {
  return (
    <div className="settings-block">
      <h3>{label}</h3>
      <label>
        Program / executable
        <input
          value={value.program}
          onChange={(event) => onChange({ ...value, program: event.target.value })}
          placeholder="cmd hoặc C:\path\agentrouter-proxy.exe"
        />
      </label>
      <label>
        Arguments
        <input
          value={formatArgs(value.args)}
          onChange={(event) =>
            onChange({ ...value, args: splitArgs(event.target.value) })
          }
          placeholder="/C npx -y 9router"
        />
      </label>
      <div className="settings-inline">
        <label>
          Port
          <input
            type="number"
            value={value.port}
            onChange={(event) =>
              onChange({ ...value, port: Number(event.target.value) || 0 })
            }
          />
        </label>
        <label>
          Health URL
          <input
            value={value.health_url}
            onChange={(event) =>
              onChange({ ...value, health_url: event.target.value })
            }
          />
        </label>
      </div>
    </div>
  );
}

export function SettingsPage({
  settings,
  settingsPath,
  onSave,
}: SettingsPageProps) {
  const [draft, setDraft] = useState<Settings>(() =>
    JSON.parse(JSON.stringify(settings)),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      await onSave(draft);
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head panel-head--row">
        <div>
          <h2>Settings</h2>
          <p>
            File cấu hình: <code>{settingsPath}</code>
          </p>
        </div>
        <button className="btn btn--primary" disabled={saving} onClick={save}>
          {saving ? "Đang lưu…" : "Save settings"}
        </button>
      </div>

      {error ? <div className="alert alert--bad">{error}</div> : null}

      <div className="settings-grid">
        <ServiceFields
          label="9Router"
          value={draft.nine_router}
          onChange={(next) => setDraft({ ...draft, nine_router: next })}
        />
        <ServiceFields
          label="AgentRouter Proxy"
          value={draft.agent_router}
          onChange={(next) => setDraft({ ...draft, agent_router: next })}
        />
        <ServiceFields
          label="Xingchi Compatibility Proxy"
          value={draft.xingchi}
          onChange={(next) => setDraft({ ...draft, xingchi: next })}
        />

        <div className="settings-block">
          <h3>API Host (devtunnel)</h3>
          <div className="settings-inline">
            <label>
              Local port
              <input
                type="number"
                value={draft.api_host.port}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    api_host: {
                      ...draft.api_host,
                      port: Number(event.target.value) || 0,
                    },
                  })
                }
              />
            </label>
            <label>
              DevTunnel ID
              <input
                value={draft.api_host.tunnel_id}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    api_host: {
                      ...draft.api_host,
                      tunnel_id: event.target.value,
                    },
                  })
                }
              />
            </label>
          </div>
          <label>
            Python executable
            <input
              value={draft.api_host.python}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  api_host: {
                    ...draft.api_host,
                    python: event.target.value,
                  },
                })
              }
              placeholder="python hoặc C:\Python312\python.exe"
            />
          </label>
          <p className="hint">
            Cần chạy <code>devtunnel user login</code> một lần. Tunnel sẽ được tạo
            tự động nếu chưa có.
          </p>
        </div>
      </div>
    </section>
  );
}

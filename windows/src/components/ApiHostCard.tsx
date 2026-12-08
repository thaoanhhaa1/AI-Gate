import { StatusPill } from "./StatusPill";
import type { ApiHostStatus } from "../types";

interface ApiHostCardProps {
  status: ApiHostStatus;
  busy: boolean;
  onToggle: () => void;
  onCopyUrl: () => void;
  onCopyToken: () => void;
}

export function ApiHostCard({
  status,
  busy,
  onToggle,
  onCopyUrl,
  onCopyToken,
}: ApiHostCardProps) {
  const tone = !status.enabled
    ? "muted"
    : status.running && status.public_url
      ? "ok"
      : status.running
        ? "warn"
        : "bad";
  const label = !status.enabled
    ? "Off"
    : status.running && status.public_url
      ? "Running"
      : status.running
        ? "Local"
        : "Check";

  return (
    <section className="api-host-card">
      <div className="api-host-head">
        <div className="service-icon service-icon--api">API</div>
        <div className="service-main">
          <div className="service-title">
            <span>API Host</span>
            <code>devtunnel</code>
          </div>
          <div className="service-detail">
            {status.public_url || (status.enabled ? "127.0.0.1:8330" : "Tắt")}
          </div>
        </div>
        <StatusPill text={label} tone={tone} />
        <button className="btn btn--primary" disabled={busy} onClick={onToggle}>
          {status.enabled ? "Tắt" : "Bật"}
        </button>
      </div>

      <div className="api-host-message">{status.message}</div>

      <div className="api-host-actions">
        <button
          className="btn btn--ghost"
          disabled={!status.public_url}
          onClick={onCopyUrl}
        >
          Copy Public Endpoint
        </button>
        <button className="btn btn--ghost" disabled={!status.enabled} onClick={onCopyToken}>
          Copy API Token
        </button>
      </div>
    </section>
  );
}

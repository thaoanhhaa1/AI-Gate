import { StatusPill } from "./StatusPill";
import { SERVICE_ICONS } from "../lib/constants";
import type { ServiceStatus } from "../types";

interface ServiceRowProps {
  service: ServiceStatus;
  busy: boolean;
  onStart: () => void;
  onStop: () => void;
}

export function ServiceRow({ service, busy, onStart, onStop }: ServiceRowProps) {
  return (
    <div className="service-row">
      <div className={`service-icon service-icon--${service.id}`}>
        {SERVICE_ICONS[service.id] ?? "AI"}
      </div>
      <div className="service-main">
        <div className="service-title">
          <span>{service.name}</span>
          <code>:{service.port}</code>
        </div>
        <div className="service-detail">{service.detail}</div>
      </div>
      <StatusPill
        text={service.running ? "Running" : "Offline"}
        tone={service.running ? "ok" : "warn"}
      />
      <div className="service-actions">
        {service.running ? (
          <button className="btn btn--ghost" disabled={busy} onClick={onStop}>
            Stop
          </button>
        ) : (
          <button className="btn btn--primary" disabled={busy} onClick={onStart}>
            Start
          </button>
        )}
      </div>
    </div>
  );
}

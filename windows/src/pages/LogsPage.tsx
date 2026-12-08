import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { LOG_TARGETS } from "../lib/constants";
import { nowLabel } from "../lib/format";

export function LogsPage() {
  const [target, setTarget] = useState(LOG_TARGETS[0].id);
  const [content, setContent] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;

    async function load() {
      try {
        const text = await api.readLog(target, 300);
        if (!alive) return;
        setContent(text || "(log trống)");
        setError("");
        setUpdatedAt(nowLabel());
      } catch (err) {
        if (!alive) return;
        setError(String(err));
      }
    }

    load();
    const timer = window.setInterval(load, 2000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [target]);

  return (
    <section className="panel logs-panel">
      <div className="panel-head panel-head--row">
        <div>
          <h2>Logs</h2>
          <p>Tự làm mới mỗi 2 giây · cập nhật lúc {updatedAt || "—"}</p>
        </div>
        <select value={target} onChange={(event) => setTarget(event.target.value)}>
          {LOG_TARGETS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      {error ? <div className="alert alert--bad">{error}</div> : null}
      <pre className="log-view">{content}</pre>
    </section>
  );
}

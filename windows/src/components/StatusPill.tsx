interface StatusPillProps {
  text: string;
  tone: "ok" | "warn" | "bad" | "muted" | "info";
}

export function StatusPill({ text, tone }: StatusPillProps) {
  return <span className={`status-pill status-pill--${tone}`}>{text}</span>;
}

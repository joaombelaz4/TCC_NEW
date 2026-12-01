import { PH_COLORS } from "../lib/phColor";

type PhStatus = "normal" | "high" | "low" | "loading" | "error" | "empty";

function getPhStatus(ph: number): PhStatus {
  if (ph < 7.2) return "low";
  if (ph > 7.6) return "high";
  return "normal";
}

const statusConfig = {
  normal: { color: PH_COLORS.ideal, bg: "rgba(34,211,238,0.1)", label: "Ideal", ring: "rgba(34,211,238,0.35)" },
  high: { color: PH_COLORS.elevated, bg: "rgba(245,158,11,0.1)", label: "Elevado", ring: "rgba(245,158,11,0.35)" },
  low: { color: PH_COLORS.low, bg: "rgba(239,68,68,0.1)", label: "Baixo", ring: "rgba(239,68,68,0.35)" },
  loading: { color: "var(--muted-foreground)", bg: "rgba(93,127,160,0.1)", label: "Carregando", ring: "rgba(93,127,160,0.2)" },
  error: { color: "#ef4444", bg: "rgba(239,68,68,0.1)", label: "Erro", ring: "rgba(239,68,68,0.35)" },
  empty: { color: "var(--muted-foreground)", bg: "rgba(93,127,160,0.1)", label: "Sem leitura", ring: "rgba(93,127,160,0.2)" },
};

interface Props {
  ph?: number;
  // "empty" = piscina sem nenhuma medição registrada ainda (estado normal, não é erro).
  state?: "loading" | "error" | "empty";
}

export default function PhGauge({ ph, state }: Props) {
  const status: PhStatus = state ?? (ph != null ? getPhStatus(ph) : "empty");
  const cfg = statusConfig[status];
  const displayPh = ph != null ? ph.toFixed(2) : "--";

  const size = 180;
  const cx = 90;
  const cy = 90;
  const r = 68;
  const minPh = 6.0;
  const maxPh = 9.0;

  function phToAngle(value: number) {
    const normalized = Math.max(0, Math.min(1, (value - minPh) / (maxPh - minPh)));
    return normalized * 360;
  }

  function polarToCartesian(angle: number) {
    const rad = ((angle - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function arcPath(from: number, to: number) {
    const start = polarToCartesian(from);
    const end = polarToCartesian(to);
    const large = to - from > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${large} 1 ${end.x} ${end.y}`;
  }

  const zones = [
    { from: minPh, to: 7.2, color: PH_COLORS.low },
    { from: 7.2, to: 7.6, color: PH_COLORS.ideal },
    { from: 7.6, to: maxPh, color: PH_COLORS.elevated },
  ];
  const indicatorPos = ph != null ? polarToCartesian(phToAngle(ph)) : null;

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(93,127,160,0.16)" strokeWidth="12" />
          {zones.map(zone => {
            const gap = 2;
            const start = phToAngle(zone.from) + gap;
            const end = phToAngle(zone.to) - gap;
            return (
              <path
                key={zone.from}
                d={arcPath(start, end)}
                fill="none"
                stroke={zone.color}
                strokeWidth="12"
                strokeLinecap="round"
              />
            );
          })}

          {indicatorPos && state !== "loading" && state !== "error" && (
            <>
              <circle cx={indicatorPos.x} cy={indicatorPos.y} r="8" fill="var(--card)" />
              <circle cx={indicatorPos.x} cy={indicatorPos.y} r="5" fill={cfg.color} stroke="var(--card)" strokeWidth="1.5" />
            </>
          )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ paddingTop: "12px" }}>
          <span
            className="font-bold leading-none"
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: "2.6rem",
              color: state ? "var(--muted-foreground)" : cfg.color,
              letterSpacing: "-0.02em",
            }}
          >
            {state === "loading" ? "···" : state === "error" ? "ERR" : state === "empty" ? "--" : displayPh}
          </span>
          <span className="text-xs mt-1 font-medium" style={{ color: cfg.color, fontFamily: "'JetBrains Mono', monospace" }}>
            pH
          </span>
        </div>
      </div>

      {/* Status badge */}
      <div
        className="mt-1 px-4 py-1.5 rounded-full text-xs font-semibold tracking-wider uppercase"
        style={{ background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.ring}`, fontFamily: "'JetBrains Mono', monospace" }}
      >
        {cfg.label}
      </div>

      <div className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[10px]" style={{ color: "var(--muted-foreground)" }}>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: PH_COLORS.low }} />Baixo</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: PH_COLORS.ideal }} />Ideal</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: PH_COLORS.elevated }} />Elevado</span>
      </div>

      <div className="flex justify-between w-full mt-3 px-2">
        {[6.0, 7.0, 7.2, 7.6, 8.0, 9.0].map((v) => (
          <span key={v} className="text-xs" style={{ color: "var(--muted-foreground)", fontFamily: "'JetBrains Mono', monospace", fontSize: "10px" }}>
            {v.toFixed(1)}
          </span>
        ))}
      </div>
    </div>
  );
}

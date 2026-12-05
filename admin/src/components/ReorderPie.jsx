// Reorder-level meter. The needle shows how much of the watched stock is
// healthy; the legend carries each status count, and clicking one drills into
// the medicines behind it. Status colours are fixed and always
// come with a written label, so the chart never relies on colour alone.
export const ROL_STATUS = [
  { key: "out", label: "Out of stock", color: "#C0392B" },
  { key: "below", label: "Below reorder level", color: "#E2704F" },
  { key: "near", label: "Near reorder level", color: "#D9962F" },
  { key: "ok", label: "Healthy", color: "#2F6B52" },
];

// Four equal zones, left to right. The needle sits at the share of watched
// medicines that are healthy (0-100 %).
const ZONES = [
  { label: "Critical", color: "#C0392B", text: "#fff" },
  { label: "Low", color: "#E2704F", text: "#fff" },
  { label: "Fair", color: "#E9B949", text: "#2B2622" },
  { label: "Healthy", color: "#2F6B52", text: "#fff" },
];

export default function ReorderPie({ counts, selected, onSelect, size = 230 }) {
  const total = ROL_STATUS.reduce((a, s) => a + (counts?.[s.key] || 0), 0);
  if (!total) {
    return (
      <div className="flex items-center justify-center text-sm text-ink-soft" style={{ height: size }}>
        No medicine has a reorder level yet.
      </div>
    );
  }

  const healthy = counts?.ok || 0;
  const pct = Math.round((healthy / total) * 100);
  const W = 360, H = 205, cx = 180, cy = 172, rOut = 135, rIn = 82, rMid = (rOut + rIn) / 2;
  const pt = (r, deg) => {
    const a = (deg * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const f = (n) => n.toFixed(2);
  const arc = (a0, a1) => {
    const [x0, y0] = pt(rOut, a0), [x1, y1] = pt(rOut, a1), [x2, y2] = pt(rIn, a1), [x3, y3] = pt(rIn, a0);
    return `M ${f(x0)} ${f(y0)} A ${rOut} ${rOut} 0 0 1 ${f(x1)} ${f(y1)} L ${f(x2)} ${f(y2)} A ${rIn} ${rIn} 0 0 0 ${f(x3)} ${f(y3)} Z`;
  };
  const tipDeg = 180 + pct * 1.8;
  const [lx, ly] = pt(rOut + 17, tipDeg);

  return (
    <div className="flex flex-wrap items-center justify-center gap-6">
      <svg viewBox={`0 0 ${W} ${H}`} width={Math.max(size + 90, 280)} role="img" aria-label={`${pct}% of watched medicines are healthy`}>
        {ZONES.map((z, i) => {
          const a0 = 180 + i * 45, a1 = a0 + 45;
          const [tx, ty] = pt(rMid, (a0 + a1) / 2);
          return (
            <g key={z.label}>
              <path d={arc(a0 + 0.6, a1 - 0.6)} fill={z.color} stroke="#FDF8F1" strokeWidth="1.5" />
              <text x={tx} y={ty + 4} fontSize="12" fontWeight="600" fill={z.text} textAnchor="middle">{z.label}</text>
            </g>
          );
        })}
        <g style={{ transform: `rotate(${pct * 1.8}deg)`, transformOrigin: `${cx}px ${cy}px`, transition: "transform .9s cubic-bezier(.2,.8,.2,1)" }}>
          <polygon points={`${cx - rOut + 8},${cy} ${cx},${cy - 7} ${cx},${cy + 7}`} fill="#2B2622" />
        </g>
        <circle cx={cx} cy={cy} r="16" fill="#2B2622" />
        <text x={lx} y={ly + 5} fontSize="20" fontWeight="800" fill="#2B2622" textAnchor="middle">{pct}%</text>
        <text x={cx} y={cy + 30} fontSize="11" fill="#5E554D" textAnchor="middle">{healthy} of {total} watched medicines are healthy</text>
      </svg>

      <ul className="text-sm space-y-1.5">
        {ROL_STATUS.map((s) => {
          const value = counts?.[s.key] || 0;
          const on = !selected || selected === s.key;
          return (
            <li key={s.key}>
              <button
                disabled={!onSelect || !value}
                onClick={() => onSelect?.(selected === s.key ? null : s.key)}
                className={`flex items-center gap-2 text-left ${on ? "" : "opacity-40"} ${onSelect && value ? "hover:underline" : ""}`}
              >
                <span className="inline-block w-3 h-3 rounded-sm shrink-0" style={{ background: s.color }} />
                <span className="text-ink">{s.label}</span>
                <span className="text-ink font-semibold">{value}</span>
              </button>
            </li>
          );
        })}
        {onSelect && <li className="text-[11px] text-ink-soft pt-1">Click a status to see the medicines.</li>}
      </ul>
    </div>
  );
}

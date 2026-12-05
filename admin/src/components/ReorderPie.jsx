// Reorder-level donut. Each slice carries its own count, and clicking one
// drills into the medicines behind it. Status colours are fixed and always
// come with a written label, so the chart never relies on colour alone.
export const ROL_STATUS = [
  { key: "out", label: "Out of stock", color: "#C0392B" },
  { key: "below", label: "Below reorder level", color: "#E2704F" },
  { key: "near", label: "Near reorder level", color: "#D9962F" },
  { key: "ok", label: "Healthy", color: "#2F6B52" },
];

export default function ReorderPie({ counts, selected, onSelect, size = 230 }) {
  const slices = ROL_STATUS.map((s) => ({ ...s, value: counts?.[s.key] || 0 })).filter((s) => s.value > 0);
  const total = slices.reduce((a, s) => a + s.value, 0);
  const cx = size / 2, cy = size / 2, rOuter = size / 2 - 18, rInner = rOuter * 0.55;

  if (!total) {
    return (
      <div className="flex items-center justify-center text-sm text-ink-soft" style={{ height: size }}>
        No medicine has a reorder level yet.
      </div>
    );
  }

  const P = (r, a) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  let angle = -Math.PI / 2;

  return (
    <div className="flex flex-wrap items-center justify-center gap-5">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label="Medicines by reorder status">
        {slices.map((s) => {
          const sweep = (s.value / total) * Math.PI * 2;
          const a0 = angle, a1 = angle + sweep;
          angle = a1;
          const big = sweep > Math.PI ? 1 : 0;
          const on = !selected || selected === s.key;
          const mid = (a0 + a1) / 2, rMid = (rOuter + rInner) / 2;
          const lx = cx + rMid * Math.cos(mid), ly = cy + rMid * Math.sin(mid);
          return (
            <g key={s.key} onClick={() => onSelect?.(selected === s.key ? null : s.key)} style={{ cursor: onSelect ? "pointer" : "default" }}>
              <path
                d={`M ${P(rOuter, a0)} A ${rOuter} ${rOuter} 0 ${big} 1 ${P(rOuter, a1)} L ${P(rInner, a1)} A ${rInner} ${rInner} 0 ${big} 0 ${P(rInner, a0)} Z`}
                fill={s.color}
                opacity={on ? 1 : 0.3}
                stroke="#FDF8F1"
                strokeWidth="2"
              >
                <title>{`${s.label}: ${s.value}`}</title>
              </path>
              {sweep > 0.28 && (
                <text x={lx} y={ly + 4} fontSize="13" fontWeight="700" fill="#fff" textAnchor="middle" pointerEvents="none">
                  {s.value}
                </text>
              )}
            </g>
          );
        })}
        <text x={cx} y={cy - 2} fontSize="20" fontWeight="700" fill="#2B2622" textAnchor="middle">{total}</text>
        <text x={cx} y={cy + 14} fontSize="9" fill="#5E554D" textAnchor="middle">watched</text>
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
                <span className="text-ink-soft">{value}</span>
              </button>
            </li>
          );
        })}
        {onSelect && <li className="text-[11px] text-ink-soft pt-1">Click a slice to see the medicines.</li>}
      </ul>
    </div>
  );
}

const STOCK_ONLY = import.meta.env.VITE_STOCK_ONLY === "true";
// soft tiles in the stock build: sage-beige, peach, sand, blue-grey, status-led for red/amber
const TINT = { teal: "#DEDEC8", blue: "#CFD9E0", amber: "#F2DDAA", red: "#F5B7A1" };

export default function StatCard({ label, value, hint, accent = "teal" }) {
  const accents = {
    teal: "text-teal",
    blue: "text-blue",
    amber: "text-amber",
    red: "text-red",
  };
  return (
    <div
      className="bg-white rounded-card border border-border shadow-card p-5"
      style={STOCK_ONLY ? { backgroundColor: TINT[accent], borderColor: "transparent" } : undefined}
    >
      <p className="text-xs uppercase tracking-wider text-ink-soft font-medium cross-mark">{label}</p>
      <p className={`font-display font-semibold text-3xl mt-2 ${accents[accent]}`}>{value}</p>
      {hint && <p className="text-xs text-ink-soft mt-1">{hint}</p>}
    </div>
  );
}

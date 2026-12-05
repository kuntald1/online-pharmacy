import { useEffect, useState } from "react";
import ReorderPie, { ROL_STATUS } from "../components/ReorderPie";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Link } from "react-router-dom";
import Layout from "../components/Layout";
import StatCard from "../components/StatCard";
import { api } from "../api/client";

const STATUS = {
  not_started: { label: "Not started", cls: "bg-gray-100 text-gray-600" },
  in_progress: { label: "Scanning", cls: "bg-amber-100 text-amber-700" },
  completed: { label: "Completed", cls: "bg-emerald-100 text-emerald-700" },
};

const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function Issue({ n, label, cls }) {
  if (!n) return null;
  return <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${cls}`}>{n} {label}</span>;
}


const HOUR_COLOR = (h) => (h < 6 ? "#A9B8C4" : h < 12 ? "#8FAE8B" : h < 18 ? "#E0A03B" : "#E2704F");
const hourLabel = (h) => `${String(h).padStart(2, "0")}:00`;

function Panel({ title, note, right, children }) {
  return (
    <div className="bg-white rounded-card border border-border shadow-card p-5">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="font-display font-semibold text-ink">{title}</p>
          {note && <p className="text-xs text-ink-soft mt-0.5">{note}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

// Area chart: last nine weeks, switchable between strips scanned and invoices uploaded.
function WeeklyChart({ weekly }) {
  const [mode, setMode] = useState("strips");
  const data = weekly.map((w) => ({
    label: new Date(w.week_start).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
    value: w[mode],
  }));
  const toggle = (
    <div className="flex bg-bg rounded-lg p-0.5 text-xs">
      {[["strips", "Strips"], ["invoices", "Invoices"]].map(([k, l]) => (
        <button key={k} onClick={() => setMode(k)} className={`px-3 py-1 rounded-md ${mode === k ? "bg-white shadow-sm text-ink font-medium" : "text-ink-soft"}`}>{l}</button>
      ))}
    </div>
  );
  return (
    <Panel title="Nine weeks" note={mode === "strips" ? "Strips scanned each week" : "Invoices uploaded each week"} right={toggle}>
      <div style={{ height: 240 }}>
        <ResponsiveContainer>
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="wk" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F5B7A1" stopOpacity={0.9} />
                <stop offset="100%" stopColor="#F5B7A1" stopOpacity={0.25} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#E6D9C6" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#5E554D" }} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#5E554D" }} tickLine={false} axisLine={false} width={36} />
            <Tooltip formatter={(v) => [v, mode === "strips" ? "Strips" : "Invoices"]} labelFormatter={(l) => `Week of ${l}`} />
            <Area type="monotone" dataKey="value" stroke="#E2704F" strokeWidth={2.5} fill="url(#wk)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

// Radial bars: strips scanned per hour of the day (last 30 days).
function HourChart({ byHour, peak }) {
  const cx = 120, cy = 120, r0 = 30, rMax = 100;
  const max = Math.max(1, ...byHour);
  const wedge = (h) => {
    const a0 = ((h * 15 - 90) * Math.PI) / 180, a1 = (((h + 1) * 15 - 90 - 1.5) * Math.PI) / 180;
    const r1 = Math.max(r0 + 2, r0 + ((rMax - r0) * byHour[h]) / max);
    const P = (r, a) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
    return `M ${P(r0, a0)} L ${P(r1, a0)} A ${r1} ${r1} 0 0 1 ${P(r1, a1)} L ${P(r0, a1)} A ${r0} ${r0} 0 0 0 ${P(r0, a0)} Z`;
  };
  return (
    <Panel title="When you scan" note="Strips by hour of day · last 30 days">
      <div className="flex justify-center">
        <svg viewBox="0 0 240 240" width="240" height="240" role="img" aria-label="Strips scanned by hour of day">
          {[0, 6, 12, 18].map((h) => {
            const a = ((h * 15 - 90) * Math.PI) / 180;
            return <text key={h} x={cx + 114 * Math.cos(a)} y={cy + 114 * Math.sin(a) + 3} fontSize="9" fill="#5E554D" textAnchor="middle">{h}</text>;
          })}
          {byHour.map((n, h) => (
            <path key={h} d={wedge(h)} fill={HOUR_COLOR(h)} opacity={n ? 1 : 0.35}>
              <title>{`${hourLabel(h)} — ${n} strips`}</title>
            </path>
          ))}
          <circle cx={cx} cy={cy} r={r0 - 3} fill="#FDF8F1" />
          <text x={cx} y={cy + 1} fontSize="13" fontWeight="600" fill="#2B2622" textAnchor="middle">{peak != null ? hourLabel(peak) : "—"}</text>
          <text x={cx} y={cy + 13} fontSize="7.5" fill="#5E554D" textAnchor="middle">your peak hour</text>
        </svg>
      </div>
      <div className="flex justify-center gap-3 text-[11px] text-ink-soft mt-1">
        {[["Night", "#A9B8C4"], ["Morning", "#8FAE8B"], ["Afternoon", "#E0A03B"], ["Evening", "#E2704F"]].map(([l, c]) => (
          <span key={l} className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: c }} />{l}</span>
        ))}
      </div>
    </Panel>
  );
}


// Reorder level, as a donut you can drill into: click a slice and the
// medicines behind it are listed underneath.
function ReorderPanel() {
  const [d, setD] = useState(null);
  const [slice, setSlice] = useState(null);

  useEffect(() => { api.get("/api/stock-mgmt/reorder").then(setD).catch(() => {}); }, []);
  if (!d) return null;

  const label = ROL_STATUS.find((s) => s.key === slice);
  const rows = slice ? d.rows.filter((r) => r.status === slice) : [];

  return (
    <Panel
      title="Reorder level (ROL)"
      note={d.needs_action ? `${d.needs_action} medicine(s) need buying` : "Nothing below the line"}
      right={<Link to="/reorder" className="text-xs text-teal font-medium">Open ROL →</Link>}
    >
      <ReorderPie counts={d.counts} selected={slice} onSelect={setSlice} size={200} />
      {slice && (
        <div className="mt-4 border-t border-border pt-3">
          <p className="text-xs font-semibold text-ink mb-2">{label.label} · {rows.length}</p>
          <ul className="space-y-1 max-h-44 overflow-y-auto">
            {rows.map((r) => (
              <li key={r.medicine_id} className="flex items-center justify-between text-sm">
                <span className="text-ink">{r.name}{r.strength ? ` ${r.strength}` : ""}</span>
                <span className="text-xs text-ink-soft">{r.sellable} in stock · level {r.reorder_level}</span>
              </li>
            ))}
            {rows.length === 0 && <li className="text-sm text-ink-soft">None.</li>}
          </ul>
        </div>
      )}
    </Panel>
  );
}

export default function StockDashboard() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/api/stock/dashboard").then(setD).catch((e) => setErr(e.message || "Failed to load"));
  }, []);

  return (
    <Layout title="Dashboard" subtitle={d ? `${d.invoice_count} invoices · ${d.strips_scanned} strips scanned` : "Stock verification at a glance"}>
      {err ? (
        <p className="text-red text-sm">{err}</p>
      ) : !d ? (
        <p className="text-ink-soft text-sm">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <StatCard label="Invoices" value={d.invoice_count} hint={`Total value ${inr(d.invoice_value)}`} accent="teal" />
            <StatCard label="Scanning in progress" value={d.in_progress} hint={`${d.not_started} not started`} accent={d.in_progress ? "amber" : "blue"} />
            <StatCard label="Verified (completed)" value={d.completed} accent="teal" />
            <StatCard label="Strips scanned" value={d.strips_scanned} accent="blue" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-6">
            <div className="lg:col-span-3"><WeeklyChart weekly={d.weekly || []} /></div>
            <div className="lg:col-span-2"><HourChart byHour={d.by_hour || Array(24).fill(0)} peak={d.peak_hour} /></div>
          </div>

          <div className="mb-6"><ReorderPanel /></div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <StatCard label="Invoices with discrepancy" value={d.with_issues} hint="Short, excess, missing or unexpected" accent={d.with_issues ? "red" : "teal"} />
            <StatCard label="Expired items" value={d.expired_items} hint="Across all invoices" accent={d.expired_items ? "red" : "teal"} />
            <StatCard label="Expiring in 3 months" value={d.expiring_items} accent={d.expiring_items ? "amber" : "teal"} />
          </div>

          <div className="bg-white rounded-card border border-border shadow-card p-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-ink cross-mark">Recent invoices</p>
              <Link to="/stock-verification" className="text-xs text-teal font-medium">Open Stock Verification →</Link>
            </div>
            {d.recent.length === 0 ? (
              <p className="text-sm text-ink-soft">No invoices uploaded yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {d.recent.map((r) => {
                  const st = STATUS[r.status] || STATUS.not_started;
                  return (
                    <Link key={r.id} to="/stock-verification" className="flex flex-wrap items-center gap-3 py-3 hover:bg-gray-50 -mx-2 px-2 rounded">
                      <div className="flex-1 min-w-[180px]">
                        <p className="text-sm font-medium text-ink">{r.wholesaler_name || "Unknown wholesaler"}</p>
                        <p className="text-xs text-ink-soft">Invoice {r.invoice_no || "—"} · {r.line_item_count} items</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Issue n={r.short} label="short" cls="bg-red-100 text-red-700" />
                        <Issue n={r.missing} label="not scanned" cls="bg-red-100 text-red-700" />
                        <Issue n={r.excess} label="excess" cls="bg-amber-100 text-amber-700" />
                        <Issue n={r.unexpected} label="not on invoice" cls="bg-purple-100 text-purple-700" />
                      </div>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${st.cls}`}>{st.label}</span>
                      <span className="text-sm font-medium text-ink w-24 text-right">{r.total_amount != null ? inr(r.total_amount) : ""}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </Layout>
  );
}

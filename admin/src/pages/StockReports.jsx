import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell } from "recharts";
import Layout from "../components/Layout";
import { api } from "../api/client";

const BLUE = "#E2704F"; // coral, matches the stock theme
const STATUS = {
  ok: { label: "Good (> 90 days)", color: "#008a17" },
  expiring: { label: "Expiring ≤ 90 days", color: "#f2a600" },
  expired: { label: "Expired", color: "#ec4647" },
  no_expiry: { label: "No expiry set", color: "#9c9c9c" },
};
const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString("en-IN");
const dt = (v) => (v ? new Date(v).toLocaleDateString("en-IN") : "—");

function Kpi({ label, value, tone }) {
  return (
    <div className="bg-white rounded-card shadow-card p-4">
      <p className="text-xs text-ink-soft">{label}</p>
      <p className={`text-xl font-semibold mt-1 ${tone === "bad" ? "text-red" : "text-ink"}`}>{value}</p>
    </div>
  );
}

function Card({ title, note, children }) {
  return (
    <div className="bg-white rounded-card shadow-card p-4">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {note && <p className="text-xs text-ink-soft mt-0.5 mb-3">{note}</p>}
      {children}
    </div>
  );
}

// Column chart: units on hand, top 10 medicines.
function ColumnCard({ data }) {
  const rows = data.slice(0, 10).map((m) => ({ name: m.medicine.length > 14 ? m.medicine.slice(0, 13) + "…" : m.medicine, full: m.medicine, units: m.on_hand }));
  return (
    <Card title="Units on hand — top 10 medicines" note="Hover a column for the full name and quantity">
      <div style={{ height: 260 }}>
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
            <CartesianGrid vertical={false} stroke="#E6D9C6" />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#666" }} interval={0} angle={-25} textAnchor="end" height={60} tickLine={false} axisLine={{ stroke: "#ccc" }} />
            <YAxis tick={{ fontSize: 11, fill: "#666" }} tickLine={false} axisLine={false} width={44} />
            <Tooltip cursor={{ fill: "rgba(0,0,0,0.04)" }} formatter={(v) => [num(v), "Units on hand"]} labelFormatter={(_, p) => p?.[0]?.payload?.full} />
            <Bar dataKey="units" fill={BLUE} radius={[4, 4, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

// Bullet chart: per medicine, sellable stock (bar) against what was received (track), with the low-stock line.
function BulletCard({ data, ratio }) {
  const rows = [...data].filter((m) => m.received > 0).sort((a, b) => b.received - a.received).slice(0, 8);
  const max = Math.max(1, ...rows.map((m) => m.received));
  return (
    <Card title="Remaining vs received — top 8 medicines" note={`Bar = sellable units now · grey track = total received · tick = low-stock line (${Math.round(ratio * 100)}% of received)`}>
      <div className="space-y-3">
        {rows.length === 0 && <p className="text-sm text-ink-soft">No stock yet.</p>}
        {rows.map((m) => {
          const low = m.sellable < ratio * m.received;
          return (
            <div key={m.medicine} className="flex items-center gap-3" title={`${m.medicine}: ${num(m.sellable)} sellable of ${num(m.received)} received`}>
              <span className="w-32 shrink-0 text-xs text-ink truncate">{m.medicine}</span>
              <div className="relative flex-1 h-5">
                <div className="absolute inset-y-0 left-0 rounded-sm bg-[#E8DCC8]" style={{ width: `${(m.received / max) * 100}%` }} />
                <div className="absolute left-0 rounded-sm" style={{ top: 6, height: 8, width: `${(m.sellable / max) * 100}%`, background: low ? "#ec4647" : BLUE }} />
                <div className="absolute w-0.5 bg-ink" style={{ top: 1, bottom: 1, left: `${((m.received * ratio) / max) * 100}%` }} />
              </div>
              <span className={`w-24 shrink-0 text-right text-xs ${low ? "text-red font-medium" : "text-ink-soft"}`}>{num(m.sellable)} / {num(m.received)}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// Pie chart: units on hand by expiry status.
function PieCard({ units }) {
  const rows = Object.entries(units).filter(([, v]) => v > 0).map(([k, v]) => ({ key: k, name: STATUS[k].label, value: v, color: STATUS[k].color }));
  const total = rows.reduce((a, r) => a + r.value, 0);
  return (
    <Card title="Stock by expiry status" note="Share of units on hand">
      {total === 0 ? <p className="text-sm text-ink-soft">No stock yet.</p> : (
        <div className="flex items-center gap-4 flex-wrap">
          <div style={{ width: 200, height: 200 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={rows} dataKey="value" nameKey="name" outerRadius={90} stroke="#fff" strokeWidth={2}>
                  {rows.map((r) => <Cell key={r.key} fill={r.color} />)}
                </Pie>
                <Tooltip formatter={(v, n) => [`${num(v)} units (${Math.round((v / total) * 100)}%)`, n]} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="text-sm space-y-1.5">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center gap-2">
                <span className="inline-block w-3 h-3 rounded-sm" style={{ background: r.color }} />
                <span className="text-ink">{r.name}</span>
                <span className="text-ink-soft">{num(r.value)} · {Math.round((r.value / total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function toCsv(cols, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [cols.map((c) => esc(c.label)).join(","), ...rows.map((r) => cols.map((c) => esc(c.csv ? c.csv(r) : r[c.key])).join(","))].join("\n");
}

function DataTable({ name, cols, rows }) {
  function download() {
    const blob = new Blob(["﻿" + toCsv(cols, rows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.csv`;
    a.click();
  }
  return (
    <div className="bg-white rounded-card shadow-card">
      <div className="flex justify-between items-center px-4 py-3 border-b border-border">
        <span className="text-xs text-ink-soft">{rows.length} rows</span>
        <button onClick={download} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs hover:bg-bg"><Download size={13} /> CSV</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-ink-soft border-b border-border">
            {cols.map((c) => <th key={c.label} className={`px-4 py-2 ${c.right ? "text-right" : ""}`}>{c.label}</th>)}
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={cols.length} className="p-6 text-ink-soft">Nothing to show.</td></tr>}
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-border last:border-0">
                {cols.map((c) => <td key={c.label} className={`px-4 py-2 ${c.right ? "text-right" : ""}`}>{c.render ? c.render(r) : r[c.key] ?? "—"}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const statusBadge = (r) => <span className="inline-flex items-center gap-1.5 text-xs"><span className="w-2 h-2 rounded-full" style={{ background: STATUS[r.status].color }} />{STATUS[r.status].label}</span>;

const TABS = [["overview", "Overview"], ["batch", "Batch-wise"], ["expiry", "Expiry"], ["supplier", "Supplier-wise receiving"], ["damaged", "Damaged"], ["valuation", "Valuation"]];

export default function StockReports() {
  const [d, setD] = useState(null);
  const [tab, setTab] = useState("overview");
  const [err, setErr] = useState("");
  useEffect(() => { api.get("/api/stock-mgmt/reports").then(setD).catch((e) => setErr(e.message || "Failed")); }, []);

  const batchCols = useMemo(() => [
    { label: "Medicine", key: "medicine" }, { label: "Batch", key: "batch_no" },
    { label: "Expiry", render: (r) => dt(r.exp_date), csv: (r) => r.exp_date || "" },
    { label: "Status", render: statusBadge, csv: (r) => STATUS[r.status].label },
    { label: "Received", key: "received", right: true }, { label: "On hand", key: "on_hand", right: true },
    { label: "Damaged", key: "damaged", right: true },
    { label: "Value", render: (r) => inr(r.value), csv: (r) => r.value, right: true },
    { label: "Supplier", key: "supplier" }, { label: "Location", key: "location" },
  ], []);

  if (!d) return <Layout title="Stock Reports">{err ? <p className="text-sm text-red">{err}</p> : <p className="text-sm text-ink-soft">Loading…</p>}</Layout>;
  const t = d.totals;
  return (
    <Layout title="Stock Reports" subtitle="Stock position, expiry, receiving and valuation">
      <div className="flex gap-1.5 mb-4 flex-wrap">
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-3 py-1.5 rounded-lg text-sm ${tab === k ? "bg-teal text-white" : "bg-white border border-border text-ink hover:bg-bg"}`}>{l}</button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="Units on hand" value={num(t.units_on_hand)} />
            <Kpi label="Stock value (at purchase rate)" value={inr(t.stock_value)} />
            <Kpi label="Expired stock value" value={inr(t.expired_value)} tone={t.expired_value > 0 ? "bad" : undefined} />
            <Kpi label="Low-stock medicines" value={t.low_stock_medicines} tone={t.low_stock_medicines > 0 ? "bad" : undefined} />
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <ColumnCard data={d.by_medicine} />
            <PieCard units={d.expiry_units} />
          </div>
          <BulletCard data={d.by_medicine} ratio={d.low_ratio} />
        </div>
      )}
      {tab === "batch" && <DataTable name="batch-wise-stock" cols={batchCols} rows={d.batches} />}
      {tab === "expiry" && <DataTable name="expiry-report" cols={batchCols} rows={d.batches.filter((b) => (b.status === "expired" || b.status === "expiring") && b.on_hand > 0)} />}
      {tab === "damaged" && <DataTable name="damaged-stock" cols={batchCols} rows={d.batches.filter((b) => b.damaged > 0)} />}
      {tab === "supplier" && (
        <DataTable name="supplier-wise-receiving" rows={d.suppliers} cols={[
          { label: "Supplier", key: "supplier" }, { label: "GRNs", key: "grns", right: true },
          { label: "Units received", key: "qty", right: true },
          { label: "Value (purchase rate)", render: (r) => inr(r.value), csv: (r) => r.value, right: true },
        ]} />
      )}
      {tab === "valuation" && (
        <DataTable name="stock-valuation" rows={[...d.by_medicine].sort((a, b) => b.value - a.value)} cols={[
          { label: "Medicine", key: "medicine" }, { label: "On hand", key: "on_hand", right: true },
          { label: "Value", render: (r) => inr(r.value), csv: (r) => r.value, right: true },
        ]} />
      )}
    </Layout>
  );
}

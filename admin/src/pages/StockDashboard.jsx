import { useEffect, useState } from "react";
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

export default function StockDashboard() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/api/stock/dashboard").then(setD).catch((e) => setErr(e.message || "Failed to load"));
  }, []);

  return (
    <Layout title="Dashboard" subtitle="Stock verification at a glance">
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

import { Fragment, useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import Layout from "../components/Layout";
import StatCard from "../components/StatCard";
import { api } from "../api/client";

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : "—");
const BADGE = {
  ok: "bg-emerald-100 text-emerald-700",
  expiring: "bg-amber-100 text-amber-700",
  expired: "bg-red-100 text-red-700",
  no_expiry: "bg-gray-100 text-gray-500",
};

export default function CurrentStock() {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  function load() {
    api.get(`/api/stock-mgmt/current-stock?q=${encodeURIComponent(search)}`)
      .then(setRows).catch((e) => setErr(e.message || "Failed to load")).finally(() => setLoading(false));
  }
  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [search]);

  const sum = (k) => rows.reduce((a, r) => a + (r[k] || 0), 0);

  return (
    <Layout
      title="Current Stock"
      subtitle="Medicine-wise stock, rolled up from batches"
      action={<input className="rounded-lg border border-border px-3 py-2 text-sm w-52" placeholder="Search medicine…" value={search} onChange={(e) => setSearch(e.target.value)} />}
    >
      {err && <p className="text-sm text-red mb-3">{err}</p>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard label="Total received" value={sum("total_received")} accent="blue" />
        <StatCard label="Available" value={sum("available")} accent="teal" />
        <StatCard label="Expired" value={sum("expired")} accent={sum("expired") ? "red" : "teal"} />
        <StatCard label="Damaged" value={sum("damaged")} accent={sum("damaged") ? "amber" : "teal"} />
      </div>

      {loading ? (
        <p className="text-ink-soft text-sm">Loading…</p>
      ) : rows.length === 0 ? (
        <div className="bg-white rounded-card border border-border shadow-card p-12 text-center text-sm text-ink-soft">
          No stock yet. Add medicines in Medicine Master, then add batches.
        </div>
      ) : (
        <div className="bg-white rounded-card border border-border shadow-card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-bg/60 text-xs uppercase tracking-wider text-ink-soft">
                <th className="w-8" />
                <th className="text-left font-medium px-3 py-3">Medicine</th>
                <th className="text-right font-medium px-3 py-3">Received</th>
                <th className="text-right font-medium px-3 py-3">Available</th>
                <th className="text-right font-medium px-3 py-3">Expired</th>
                <th className="text-right font-medium px-3 py-3">Damaged</th>
                <th className="text-left font-medium px-3 py-3">Nearest expiry</th>
                <th className="text-left font-medium px-3 py-3">Location</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.medicine_id}>
                  <tr className="border-b border-border hover:bg-bg/40 cursor-pointer" onClick={() => setOpen({ ...open, [r.medicine_id]: !open[r.medicine_id] })}>
                    <td className="pl-3 text-ink-soft">{r.batch_count > 0 ? (open[r.medicine_id] ? <ChevronDown size={16} /> : <ChevronRight size={16} />) : null}</td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-ink">{r.name}</p>
                      <p className="text-xs text-ink-soft">{[r.dosage_form, r.strength].filter(Boolean).join(" ")} · {r.batch_count} batch{r.batch_count === 1 ? "" : "es"}</p>
                    </td>
                    <td className="px-3 py-3 text-right">{r.total_received}</td>
                    <td className="px-3 py-3 text-right font-semibold text-ink">{r.available}</td>
                    <td className={`px-3 py-3 text-right ${r.expired ? "text-red font-semibold" : ""}`}>{r.expired}</td>
                    <td className={`px-3 py-3 text-right ${r.damaged ? "text-amber font-semibold" : ""}`}>{r.damaged}</td>
                    <td className="px-3 py-3">{fmtDate(r.nearest_expiry)}</td>
                    <td className="px-3 py-3">{r.locations.join(", ") || "—"}</td>
                  </tr>
                  {open[r.medicine_id] && (
                    <tr className="bg-bg/40 border-b border-border">
                      <td />
                      <td colSpan={7} className="px-3 py-3">
                        <div className="flex flex-wrap gap-2">
                          {r.batches.map((b) => (
                            <span key={b.batch_no} className={`text-xs px-2.5 py-1 rounded-full font-medium ${BADGE[b.status]}`}>
                              {b.batch_no} · {b.current_qty} · exp {fmtDate(b.exp_date)}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Layout>
  );
}

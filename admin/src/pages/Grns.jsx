import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Flag, Search, X } from "lucide-react";
import Layout from "../components/Layout";
import { api } from "../api/client";

const d = (v) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
const EMPTY = { q: "", vendor_id: "", invoice_id: "", date_from: "", date_to: "" };

export default function Grns() {
  const [rows, setRows] = useState([]);
  const [filters, setFilters] = useState(EMPTY);
  const [opts, setOpts] = useState({ vendors: [], invoices: [] });
  const [open, setOpen] = useState({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  // Invoice choices follow the chosen vendor.
  useEffect(() => {
    const qs = filters.vendor_id ? `?vendor_id=${filters.vendor_id}` : "";
    api.get(`/api/stock-mgmt/grn-filters${qs}`).then(setOpts).catch(() => {});
  }, [filters.vendor_id]);

  useEffect(() => {
    const t = setTimeout(() => {
      const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
      setLoading(true);
      api.get(`/api/stock-mgmt/grns${qs ? `?${qs}` : ""}`)
        .then(setRows).catch((e) => setErr(e.message)).finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [filters]);

  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value, ...(k === "vendor_id" ? { invoice_id: "" } : {}) }));
  const active = Object.values(filters).some(Boolean);

  // One card per invoice, its GRNs inside — a part-by-part receipt reads as
  // one story instead of scattered rows.
  const groups = useMemo(() => {
    const byInvoice = new Map();
    rows.forEach((g) => {
      const key = g.invoice_id;
      if (!byInvoice.has(key)) {
        byInvoice.set(key, { invoice_id: key, invoice_no: g.invoice_no, supplier_name: g.supplier_name, grns: [] });
      }
      byInvoice.get(key).grns.push(g);
    });
    return [...byInvoice.values()].map((grp) => ({
      ...grp,
      units: grp.grns.reduce((a, g) => a + g.total_qty, 0),
      manual: grp.grns.reduce((a, g) => a + g.manual_count, 0),
      last: grp.grns[0]?.received_date,
    }));
  }, [rows]);

  const field = "rounded-lg border border-border px-3 py-2 text-sm bg-white";

  return (
    <Layout title="Stock Receiving (GRN)" subtitle="Every receipt into stock, grouped by the invoice it came from">
      <div className="bg-white rounded-card border border-border shadow-card p-4 mb-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[220px]">
            <label className="text-xs text-ink-soft block mb-1">Search</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
              <input className={`${field} w-full pl-8`} placeholder="GRN, invoice, challan, medicine or batch…" value={filters.q} onChange={set("q")} />
            </div>
          </div>
          <div>
            <label className="text-xs text-ink-soft block mb-1">Vendor</label>
            <select className={field} value={filters.vendor_id} onChange={set("vendor_id")}>
              <option value="">All vendors</option>
              {opts.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-ink-soft block mb-1">Invoice</label>
            <select className={field} value={filters.invoice_id} onChange={set("invoice_id")}>
              <option value="">All invoices</option>
              {opts.invoices.map((i) => <option key={i.id} value={i.id}>{i.invoice_no || `#${i.id}`}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-ink-soft block mb-1">From</label>
            <input type="date" className={field} value={filters.date_from} onChange={set("date_from")} />
          </div>
          <div>
            <label className="text-xs text-ink-soft block mb-1">To</label>
            <input type="date" className={field} value={filters.date_to} onChange={set("date_to")} />
          </div>
          {active && (
            <button onClick={() => setFilters(EMPTY)} className="flex items-center gap-1 px-3 py-2 text-sm text-ink-soft hover:text-ink">
              <X size={14} /> Clear
            </button>
          )}
        </div>
      </div>

      {err && <p className="text-sm text-red mb-3">{err}</p>}
      {loading && <p className="text-sm text-ink-soft">Loading…</p>}
      {!loading && groups.length === 0 && (
        <p className="bg-white rounded-card border border-border shadow-card p-6 text-sm text-ink-soft">
          {active ? "No receipts match these filters." : "No GRN yet. Use “Merge to stock” inside Stock Verification."}
        </p>
      )}

      <div className="space-y-4">
        {groups.map((grp) => (
          <div key={grp.invoice_id} className="bg-white rounded-card border border-border shadow-card overflow-hidden">
            <div className="px-4 py-3 bg-bg/60 border-b border-border flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-display font-semibold text-ink">Invoice {grp.invoice_no || `#${grp.invoice_id}`}</span>
              <span className="text-sm text-ink-soft">{grp.supplier_name}</span>
              <span className="ml-auto text-xs text-ink-soft">
                {grp.grns.length} receipt{grp.grns.length === 1 ? "" : "s"} · {grp.units} units · last {d(grp.last)}
              </span>
              {grp.manual > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-amber-100 text-amber-800">
                  <Flag size={10} /> {grp.manual} manual
                </span>
              )}
            </div>

            <div className="divide-y divide-border">
              {grp.grns.map((g) => (
                <div key={g.id}>
                  <button className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-bg/40" onClick={() => setOpen({ ...open, [g.id]: !open[g.id] })}>
                    {open[g.id] ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    <span className="font-medium text-ink text-sm">{g.grn_no}</span>
                    {g.challan_no && <span className="text-xs text-ink-soft">Challan {g.challan_no}</span>}
                    <span className="ml-auto text-xs text-ink-soft">{d(g.received_date)} · {g.total_qty} units · {g.created_by}</span>
                  </button>
                  {open[g.id] && (
                    <div className="px-4 pb-4 overflow-x-auto">
                      {g.remarks && <p className="text-xs text-ink-soft mb-2">Remarks: {g.remarks}</p>}
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs text-ink border-b-2 border-border">
                            <th className="py-1.5 font-semibold uppercase tracking-wide">Medicine</th>
                            <th className="font-semibold uppercase tracking-wide">Batch</th>
                            <th className="font-semibold uppercase tracking-wide">Exp</th>
                            <th className="font-semibold uppercase tracking-wide">Qty</th>
                            <th className="font-semibold uppercase tracking-wide">Rate</th>
                            <th className="font-semibold uppercase tracking-wide">MRP</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.items.map((i) => (
                            <tr key={i.id} className="border-t border-border">
                              <td className="py-1.5">
                                {i.product_name}
                                {i.added_manually && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">Manual</span>}
                              </td>
                              <td>{i.batch_no}</td>
                              <td>{d(i.exp_date)}</td>
                              <td>{i.received_qty}</td>
                              <td>{i.purchase_rate ?? "—"}</td>
                              <td>{i.mrp ?? "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Layout>
  );
}

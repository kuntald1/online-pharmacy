import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Flag } from "lucide-react";
import Layout from "../components/Layout";
import { api } from "../api/client";

const d = (v) => (v ? new Date(v).toLocaleDateString("en-IN") : "—");

export default function Grns() {
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState({});
  const [err, setErr] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      api.get(`/api/stock-mgmt/grns${q ? `?q=${encodeURIComponent(q)}` : ""}`).then(setRows).catch((e) => setErr(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <Layout title="Stock Receiving (GRN)">
      <input
        className="w-full max-w-sm mb-4 px-3 py-2 rounded-lg border border-border text-sm"
        placeholder="Search GRN, invoice or supplier…"
        value={q} onChange={(e) => setQ(e.target.value)}
      />
      {err && <p className="text-sm text-red mb-3">{err}</p>}
      <div className="bg-white rounded-card shadow-card divide-y divide-border">
        {rows.length === 0 && <p className="p-6 text-sm text-ink-soft">No GRN yet. Use “Merge to stock” inside Stock Verification.</p>}
        {rows.map((g) => (
          <div key={g.id}>
            <button className="w-full flex items-center gap-3 px-4 py-3 text-left" onClick={() => setOpen({ ...open, [g.id]: !open[g.id] })}>
              {open[g.id] ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              <div className="flex-1 text-sm">
                <span className="font-medium text-ink">{g.grn_no}</span>
                <span className="text-ink-soft"> · {g.supplier_name} · Invoice {g.invoice_no || "—"}{g.challan_no ? ` · Challan ${g.challan_no}` : ""}</span>
                {g.manual_count > 0 && (
                  <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-amber-100 text-amber-800"><Flag size={10} /> {g.manual_count} manual</span>
                )}
              </div>
              <div className="text-xs text-ink-soft text-right">{d(g.received_date)} · {g.total_qty} units · {g.created_by}</div>
            </button>
            {open[g.id] && (
              <div className="px-4 pb-4 overflow-x-auto">
                {g.remarks && <p className="text-xs text-ink-soft mb-2">Remarks: {g.remarks}</p>}
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-ink-soft">
                    <th className="py-1">Medicine</th><th>Batch</th><th>Exp</th><th>Qty</th><th>Rate</th><th>MRP</th>
                  </tr></thead>
                  <tbody>
                    {g.items.map((i) => (
                      <tr key={i.id} className="border-t border-border">
                        <td className="py-1.5">{i.product_name}{i.added_manually && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">Manual</span>}</td>
                        <td>{i.batch_no}</td><td>{d(i.exp_date)}</td><td>{i.received_qty}</td>
                        <td>{i.purchase_rate ?? "—"}</td><td>{i.mrp ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>
    </Layout>
  );
}

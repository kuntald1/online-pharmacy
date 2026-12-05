import { useEffect, useState } from "react";
import { Loader2, AlertTriangle, CheckCircle2, Flag } from "lucide-react";
import SimpleModal from "./SimpleModal";
import { inputClass } from "./Field";
import { api } from "../api/client";

// Two medicines can share a name, so the dropdown also shows the strength,
// the maker and the batch numbers already in stock under that medicine.
function medicineLabel(m) {
  const parts = [m.name];
  if (m.strength) parts.push(m.strength);
  if (m.manufacturer) parts.push(m.manufacturer);
  const label = parts.join(" · ");
  const batches = m.batch_nos || [];
  if (!batches.length) return `${label} — no batches yet`;
  const shown = batches.slice(0, 3).join(", ");
  return `${label} — ${shown}${batches.length > 3 ? ` +${batches.length - 3} more` : ""}`;
}

// Merge scanned quantities of one invoice into stock, creating a GRN.
export default function MergeToStockModal({ invoiceId, onClose, onDone }) {
  const [data, setData] = useState(null);
  const [sel, setSel] = useState({});      // line_item_id -> { on, medicine_id, create_new }
  const [challan, setChallan] = useState("");
  const [remarks, setRemarks] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [grn, setGrn] = useState(null);

  useEffect(() => {
    api.get(`/api/stock-mgmt/merge-preview/${invoiceId}`)
      .then((d) => {
        setData(d);
        const s = {};
        d.rows.forEach((r) => {
          s[r.line_item_id] = { on: r.to_merge > 0, medicine_id: r.suggested_medicine_id || "", create_new: false };
        });
        setSel(s);
      })
      .catch((e) => setErr(e.message || "Failed to load"));
  }, [invoiceId]);

  const upd = (id, patch) => setSel((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  const mergeable = data ? data.rows.filter((r) => r.to_merge > 0) : [];
  const chosen = mergeable.filter((r) => sel[r.line_item_id]?.on);
  const incomplete = chosen.some((r) => !sel[r.line_item_id].medicine_id && !sel[r.line_item_id].create_new);
  const total = chosen.reduce((a, r) => a + r.to_merge, 0);

  async function submit() {
    setErr(""); setBusy(true);
    try {
      const res = await api.post(`/api/stock-mgmt/merge/${invoiceId}`, {
        items: chosen.map((r) => ({
          line_item_id: r.line_item_id,
          medicine_id: sel[r.line_item_id].create_new ? null : Number(sel[r.line_item_id].medicine_id),
          create_new: !!sel[r.line_item_id].create_new,
        })),
        challan_no: challan, remarks,
      });
      setGrn(res);
      onDone?.();
    } catch (e) {
      setErr(e.message || "Merge failed");
    } finally {
      setBusy(false);
    }
  }

  if (grn) {
    return (
      <SimpleModal title="Merged to stock" onClose={onClose}>
        <div className="flex items-start gap-3">
          <CheckCircle2 className="text-teal shrink-0" size={22} />
          <div className="text-sm text-ink">
            <p><b>{grn.grn_no}</b> created — {grn.total_qty} units from {grn.items.length} batch{grn.items.length === 1 ? "" : "es"} added to Current Stock.</p>
            <p className="text-ink-soft mt-1">Supplier: {grn.supplier_name}</p>
          </div>
        </div>
        <div className="flex justify-end mt-5">
          <button onClick={onClose} className="px-4 py-2 rounded-lg bg-teal text-white text-sm">Close</button>
        </div>
      </SimpleModal>
    );
  }

  return (
    <SimpleModal title="Merge to stock" onClose={onClose} wide>
      {!data && !err && <Loader2 className="animate-spin text-teal" />}
      {data && (
        <div className="space-y-4">
          <p className="text-xs text-ink-soft">
            Invoice {data.invoice_no || "—"} · Vendor: <b className="text-ink">{data.vendor_name || "—"}</b>.
            Only the <b>scanned</b> quantity is added to stock; what was merged earlier is not counted again.
          </p>
          {!data.vendor_id && (
            <p className="flex items-center gap-2 text-sm bg-amber-100 text-amber-800 rounded-lg px-3 py-2">
              <AlertTriangle size={14} /> Link this invoice to a vendor first (pencil icon next to the invoice name).
            </p>
          )}
          {!data.has_session && <p className="text-sm text-ink-soft">Nothing has been scanned for this invoice yet.</p>}

          {mergeable.length === 0 && data.has_session && (
            <p className="text-sm text-ink-soft">Nothing new to merge — all scanned rows are already in stock.</p>
          )}

          {mergeable.length > 0 && (
            <>
              <div className="flex items-center justify-between text-xs">
                <button
                  className="text-teal hover:underline"
                  onClick={() => setSel((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { ...v, on: mergeable.some((r) => String(r.line_item_id) === k) }])))}
                >Select all scanned</button>
                <span className="text-ink-soft">{chosen.length} selected · {total} units</span>
              </div>
              <div className="border border-border rounded-lg divide-y divide-border">
                {mergeable.map((r) => {
                  const s = sel[r.line_item_id] || {};
                  return (
                    <div key={r.line_item_id} className="p-3 text-sm">
                      <label className="flex items-start gap-3">
                        <input type="checkbox" className="mt-1" checked={!!s.on} onChange={(e) => upd(r.line_item_id, { on: e.target.checked })} />
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-ink">{r.product_name}</span>
                            <span className="text-xs text-ink-soft">Batch {r.batch_no} · Exp {r.exp_date || "—"}</span>
                            {r.added_manually && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] bg-amber-100 text-amber-800"><Flag size={9} /> Manual</span>
                            )}
                          </div>
                          <p className="text-xs text-ink-soft mt-0.5">
                            Invoice {r.invoice_qty} · Scanned {r.scanned_qty}
                            {r.merged_qty > 0 && <> · Already merged {r.merged_qty}</>}
                            {" → "}<b className="text-ink">add {r.to_merge}</b>
                          </p>
                          {r.issue === "short" && <p className="text-xs text-amber-700 mt-0.5">Short — only the scanned quantity is received.</p>}
                          {r.issue === "excess" && <p className="text-xs text-amber-700 mt-0.5">Excess — scanned more than invoiced; the scanned quantity is received.</p>}
                        </div>
                      </label>
                      {s.on && (
                        <div className="ml-7 mt-2 flex items-center gap-2">
                          <select
                            className={inputClass}
                            disabled={s.create_new}
                            value={s.medicine_id}
                            onChange={(e) => upd(r.line_item_id, { medicine_id: e.target.value })}
                          >
                            <option value="">Select medicine from Medicine Master…</option>
                            {data.medicines.map((m) => (
                              <option key={m.id} value={m.id}>{medicineLabel(m)}</option>
                            ))}
                          </select>
                          <label className="flex items-center gap-1 text-xs text-ink whitespace-nowrap">
                            <input type="checkbox" checked={!!s.create_new} onChange={(e) => upd(r.line_item_id, { create_new: e.target.checked })} />
                            Create new
                          </label>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {data.unexpected.length > 0 && (
            <div className="text-xs bg-purple-50 text-purple-800 rounded-lg px-3 py-2">
              <p className="font-medium flex items-center gap-1"><AlertTriangle size={12} /> Not merged — scanned but not on this invoice:</p>
              <ul className="mt-1 list-disc ml-5">
                {data.unexpected.map((u, i) => <li key={i}>{u.medicine_name || "Unknown"} · batch {u.batch_no} · {u.qty}</li>)}
              </ul>
              <p className="mt-1">Use “Add to invoice” (with a reason) first, then merge.</p>
            </div>
          )}

          {mergeable.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              <input className={inputClass} placeholder="Challan no. (optional)" value={challan} onChange={(e) => setChallan(e.target.value)} />
              <input className={inputClass} placeholder="Remarks (optional)" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </div>
          )}
        </div>
      )}
      {err && <p className="text-sm text-red mt-3">{err}</p>}
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg border border-border text-sm">Cancel</button>
        <button
          onClick={submit}
          disabled={busy || !data?.vendor_id || chosen.length === 0 || incomplete}
          className="px-4 py-2 rounded-lg bg-teal text-white text-sm disabled:opacity-50"
        >
          {busy ? "Merging…" : `Merge ${total || ""} to stock`}
        </button>
      </div>
    </SimpleModal>
  );
}

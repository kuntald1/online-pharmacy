import { useEffect, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import Layout from "../components/Layout";
import SimpleModal from "../components/SimpleModal";
import { Field, inputClass } from "../components/Field";
import { api } from "../api/client";

const inr = (n) => `₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
const d = (v) => (v ? new Date(v).toLocaleDateString("en-IN") : "—");
const today = () => new Date().toISOString().slice(0, 10);

function EntryModal({ vendor, onClose, onSaved }) {
  const [f, setF] = useState({ entry_type: "payment", amount: "", increases_payable: false, entry_date: today(), description: "", payment_mode: "", reference: "" });
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr("");
    try {
      await api.post("/api/stock-mgmt/vendor-ledger/entries", { ...f, vendor_id: vendor.id, amount: Number(f.amount) });
      onSaved(); onClose();
    } catch (ex) { setErr(ex.message || "Failed"); }
  }
  return (
    <SimpleModal title={`New entry — ${vendor.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Type">
          <select className={inputClass} value={f.entry_type} onChange={set("entry_type")}>
            <option value="payment">Payment made</option>
            <option value="price_adjustment">Price adjustment</option>
            <option value="manual">Other manual entry</option>
          </select>
        </Field>
        {f.entry_type !== "payment" && (
          <Field label="Effect on what we owe">
            <select className={inputClass} value={f.increases_payable ? "up" : "down"} onChange={(e) => setF({ ...f, increases_payable: e.target.value === "up" })}>
              <option value="down">We owe LESS (debit note / price decrease)</option>
              <option value="up">We owe MORE (extra charge)</option>
            </select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)"><input className={inputClass} type="number" step="0.01" min="0" required value={f.amount} onChange={set("amount")} /></Field>
          <Field label="Date"><input className={inputClass} type="date" value={f.entry_date} onChange={set("entry_date")} /></Field>
        </div>
        {f.entry_type === "payment" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Mode"><input className={inputClass} placeholder="UPI / Bank / Cash" value={f.payment_mode} onChange={set("payment_mode")} /></Field>
            <Field label="Reference"><input className={inputClass} placeholder="UTR / cheque no." value={f.reference} onChange={set("reference")} /></Field>
          </div>
        )}
        <Field label={f.entry_type === "payment" ? "Note (optional)" : "Description"}>
          <input className={inputClass} value={f.description} onChange={set("description")} />
        </Field>
        {err && <p className="text-sm text-red mb-3">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-border text-sm">Cancel</button>
          <button className="px-4 py-2 rounded-lg bg-teal text-white text-sm">Save</button>
        </div>
      </form>
    </SimpleModal>
  );
}

export default function VendorLedger() {
  const [list, setList] = useState([]);
  const [sel, setSel] = useState(null);
  const [led, setLed] = useState(null);
  const [modal, setModal] = useState(false);
  const [err, setErr] = useState("");

  const loadList = () => api.get("/api/stock-mgmt/vendor-ledger/summary").then(setList).catch((e) => setErr(e.message));
  const loadLedger = (id) => api.get(`/api/stock-mgmt/vendor-ledger/vendors/${id}`).then(setLed).catch((e) => setErr(e.message));
  useEffect(() => { loadList(); }, []);
  useEffect(() => { if (sel) loadLedger(sel.vendor_id); }, [sel]);

  async function postDraft(id) {
    try { await api.post(`/api/stock-mgmt/vendor-ledger/entries/${id}/post`, {}); loadLedger(sel.vendor_id); loadList(); }
    catch (e) { setErr(e.message); }
  }

  if (!sel) {
    return (
      <Layout title="Vendor Ledger" subtitle="What you owe each vendor">
        {err && <p className="text-sm text-red mb-3">{err}</p>}
        <div className="bg-white rounded-card shadow-card divide-y divide-border">
          {list.map((v) => (
            <button key={v.vendor_id} onClick={() => setSel(v)} className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-bg">
              <span className="text-sm text-ink">{v.name}{!v.is_active && <span className="ml-2 text-xs text-ink-soft">(inactive)</span>}</span>
              <span className="text-sm flex items-center gap-3">
                {v.drafts > 0 && <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{v.drafts} draft</span>}
                <b className={v.balance > 0 ? "text-red" : "text-ink"}>{inr(v.balance)}{v.balance > 0 ? " payable" : v.balance < 0 ? " advance" : ""}</b>
              </span>
            </button>
          ))}
          {list.length === 0 && <p className="p-6 text-sm text-ink-soft">No vendors yet.</p>}
        </div>
      </Layout>
    );
  }

  return (
    <Layout
      title={sel.name}
      subtitle="Vendor ledger"
      action={
        <div className="flex gap-2">
          <button onClick={() => { setSel(null); setLed(null); loadList(); }} className="flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-sm"><ArrowLeft size={14} /> All vendors</button>
          <button onClick={() => setModal(true)} className="flex items-center gap-1 px-3 py-2 rounded-lg bg-teal text-white text-sm"><Plus size={14} /> New entry</button>
        </div>
      }
    >
      {err && <p className="text-sm text-red mb-3">{err}</p>}
      {led && (
        <>
          <p className="text-sm mb-4">Balance: <b className={led.balance > 0 ? "text-red" : "text-ink"}>{inr(led.balance)}{led.balance > 0 ? " payable to vendor" : led.balance < 0 ? " advance with vendor" : ""}</b></p>

          {led.drafts.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-card p-3 mb-4">
              <p className="text-xs font-medium text-amber-800 mb-2">Draft entries — not in the balance until posted</p>
              {led.drafts.map((e) => (
                <div key={e.id} className="flex items-center gap-3 text-sm py-1">
                  <span className="flex-1 text-ink">{e.description || e.type_label}</span>
                  <b>{e.amount < 0 ? "−" : "+"}{inr(e.amount)}</b>
                  <button className="text-xs text-teal" onClick={() => postDraft(e.id)}>Post</button>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white rounded-card shadow-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-ink-soft border-b border-border">
                <th className="px-4 py-2">Date</th><th>Type</th><th>Details</th><th className="text-right">Payable +</th><th className="text-right">Payable −</th><th className="text-right px-4">Balance</th>
              </tr></thead>
              <tbody>
                {led.entries.length === 0 && <tr><td colSpan={6} className="p-6 text-ink-soft">No entries yet.</td></tr>}
                {led.entries.map((e) => (
                  <tr key={e.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-2 whitespace-nowrap">{d(e.entry_date)}</td>
                    <td>{e.type_label}</td>
                    <td className="text-ink-soft text-xs">
                      {e.invoice_no && <>Inv {e.invoice_no} · </>}{e.description}
                      {e.payment_mode && <> · {e.payment_mode}</>}{e.reference && <> · {e.reference}</>}
                    </td>
                    <td className="text-right">{e.amount > 0 ? inr(e.amount) : ""}</td>
                    <td className="text-right">{e.amount < 0 ? inr(e.amount) : ""}</td>
                    <td className="text-right px-4 font-medium">{inr(e.balance)}{e.balance < 0 ? " Cr" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {modal && <EntryModal vendor={sel} onClose={() => setModal(false)} onSaved={() => { loadLedger(sel.vendor_id); loadList(); }} />}
    </Layout>
  );
}

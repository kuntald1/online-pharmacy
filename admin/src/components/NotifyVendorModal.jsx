import { useEffect, useState } from "react";
import { Loader2, MessageCircle, Mail, CheckCircle2 } from "lucide-react";
import SimpleModal from "./SimpleModal";
import { inputClass } from "./Field";
import { api } from "../api/client";
import ConfirmModal from "./ConfirmModal";

const inr = (n) => `${n < 0 ? "−" : "+"}₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;

// Per-invoice: build ledger drafts from the scan, post them, and tell the vendor.
export default function NotifyVendorModal({ invoiceId, onClose }) {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState("");
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState(null);

  function apply(d) {
    setData(d);
    setMsg(d.message);
    setEmail((e) => e || d.vendor?.email || "");
  }

  useEffect(() => {
    api.post(`/api/stock-mgmt/vendor-ledger/invoice/${invoiceId}/generate`, {})
      .then(apply).catch((e) => setErr(e.message || "Failed"));
  }, [invoiceId]);

  const drafts = data?.entries.filter((e) => e.status === "draft") || [];

  async function post() {
    setBusy(true); setErr("");
    try {
      apply(await api.post(`/api/stock-mgmt/vendor-ledger/invoice/${invoiceId}/post-all`, {}));
      setInfo("Posted to the vendor ledger.");
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function patchDraft(id, amount) {
    try {
      await api.patch(`/api/stock-mgmt/vendor-ledger/entries/${id}`, { amount: Number(amount) });
      apply(await api.get(`/api/stock-mgmt/vendor-ledger/invoice/${invoiceId}`));
    } catch (e) { setErr(e.message); }
  }
  function askDelDraft(entry) {
    setConfirmDialog({
      title: "Remove this draft entry?",
      message: `“${entry.description || entry.type_label}” will not be recorded in the vendor's ledger.`,
      confirmLabel: "Remove",
      onConfirm: async () => {
        await api.delete(`/api/stock-mgmt/vendor-ledger/entries/${entry.id}`);
        apply(await api.get(`/api/stock-mgmt/vendor-ledger/invoice/${invoiceId}`));
      },
    });
  }
  async function sendEmail() {
    setBusy(true); setErr(""); setInfo("");
    try {
      await api.post(`/api/stock-mgmt/vendor-ledger/invoice/${invoiceId}/notify-email`, { to_email: email, message: msg });
      setInfo(`Email sent to ${email}`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const waUrl = data?.vendor?.phone
    ? (() => {
        let d = data.vendor.phone.replace(/\D/g, "");
        if (d.length === 10) d = "91" + d;
        return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
      })()
    : null;

  return (
    <SimpleModal title="Notify vendor" onClose={onClose} wide>
      {!data && !err && <Loader2 className="animate-spin text-teal" />}
      {data && (
        <div className="space-y-4 text-sm">
          <p className="text-xs text-ink-soft">Vendor: <b className="text-ink">{data.vendor.name}</b> · Invoice {data.invoice_no || "—"}</p>

          <div>
            <p className="text-xs font-medium text-ink-soft mb-1">Ledger entries for this invoice</p>
            <div className="border border-border rounded-lg divide-y divide-border">
              {data.entries.length === 0 && <p className="p-3 text-ink-soft">Nothing to record.</p>}
              {data.entries.map((e) => (
                <div key={e.id} className="p-2.5 flex items-center gap-2">
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${e.status === "draft" ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-700"}`}>{e.status === "draft" ? "Draft" : "Posted"}</span>
                  <span className="flex-1 text-xs text-ink">{e.description || e.type_label}</span>
                  {e.status === "draft" ? (
                    <>
                      <input type="number" step="0.01" defaultValue={e.amount} className="w-28 rounded border border-border px-2 py-1 text-xs"
                        onBlur={(ev) => Number(ev.target.value) !== e.amount && patchDraft(e.id, ev.target.value)} />
                      <button className="text-xs text-red" onClick={() => askDelDraft(e)}>Remove</button>
                    </>
                  ) : (
                    <span className="text-xs font-medium text-ink">{inr(e.amount)}</span>
                  )}
                </div>
              ))}
            </div>
            {drafts.length > 0 && (
              <div className="flex items-center justify-between mt-2">
                <p className="text-[11px] text-ink-soft">+ means we owe more · − means we owe less. Edit the amount if needed.</p>
                <button onClick={post} disabled={busy} className="px-3 py-1.5 rounded-lg bg-teal text-white text-xs disabled:opacity-50">Post {drafts.length} to ledger</button>
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-medium text-ink-soft mb-1">Message</p>
            <textarea className={inputClass} rows={9} value={msg} onChange={(e) => setMsg(e.target.value)} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {waUrl ? (
              <a href={waUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-green-600 text-white text-sm">
                <MessageCircle size={14} /> Open in WhatsApp
              </a>
            ) : (
              <span className="text-xs text-amber-700">Add a phone number in Vendor Master to use WhatsApp.</span>
            )}
            <input className={`${inputClass} !w-64`} placeholder="Vendor email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button onClick={sendEmail} disabled={busy || !email} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-sm disabled:opacity-50">
              <Mail size={14} /> Email (with PDF)
            </button>
          </div>
          {info && <p className="text-xs text-green-700 flex items-center gap-1"><CheckCircle2 size={13} /> {info}</p>}
        </div>
      )}
      {err && <p className="text-sm text-red mt-3">{err}</p>}
      {confirmDialog && <ConfirmModal dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />}
      <div className="flex justify-end mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg border border-border text-sm">Close</button>
      </div>
    </SimpleModal>
  );
}

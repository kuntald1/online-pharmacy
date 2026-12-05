import { useEffect, useMemo, useState } from "react";
import { Mail, Plus, Send, Trash2, Link2, Copy, Check } from "lucide-react";
import Layout from "../components/Layout";
import SimpleModal from "../components/SimpleModal";
import { inputClass } from "../components/Field";
import ReorderPie, { ROL_STATUS } from "../components/ReorderPie";
import { api } from "../api/client";

const LABEL = Object.fromEntries(ROL_STATUS.map((s) => [s.key, s]));
const dt = (v) => (v ? new Date(v).toLocaleString("en-IN") : "—");

function Badge({ status }) {
  const s = LABEL[status];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap">
      <span className="w-2 h-2 rounded-full" style={{ background: s.color }} />
      {s.label}
    </span>
  );
}

// Pick quantities and a vendor, then email the request.
function RequestModal({ rows, vendors, onClose, onSent }) {
  const [qty, setQty] = useState(() => Object.fromEntries(rows.map((r) => [r.medicine_id, r.suggested_qty || 1])));
  const [picked, setPicked] = useState(() => Object.fromEntries(rows.map((r) => [r.medicine_id, true])));
  const [vendorId, setVendorId] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = rows.filter((r) => picked[r.medicine_id] && Number(qty[r.medicine_id]) > 0);

  async function send() {
    setBusy(true); setErr("");
    try {
      const res = await api.post("/api/stock-mgmt/reorder/request", {
        vendor_id: Number(vendorId),
        items: chosen.map((r) => ({ medicine_id: r.medicine_id, qty: Number(qty[r.medicine_id]) })),
        note,
      });
      onSent(`Request emailed to ${res.vendor}.`);
      onClose();
    } catch (e) { setErr(e.message || "Could not send"); setBusy(false); }
  }

  return (
    <SimpleModal title="Send purchase request" onClose={onClose} wide>
      <div className="space-y-4">
        <div className="border border-border rounded-lg divide-y divide-border max-h-72 overflow-y-auto">
          {rows.map((r) => (
            <label key={r.medicine_id} className="flex items-center gap-3 p-2.5 text-sm">
              <input type="checkbox" checked={!!picked[r.medicine_id]} onChange={(e) => setPicked({ ...picked, [r.medicine_id]: e.target.checked })} />
              <span className="flex-1 text-ink">
                {r.name}{r.strength ? ` ${r.strength}` : ""}
                <span className="text-xs text-ink-soft"> · {r.sellable} in stock · level {r.reorder_level}</span>
              </span>
              <input type="number" min="1" className="w-24 rounded border border-border px-2 py-1 text-sm"
                value={qty[r.medicine_id]} onChange={(e) => setQty({ ...qty, [r.medicine_id]: e.target.value })} />
            </label>
          ))}
        </div>
        <select className={inputClass} value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
          <option value="">Select vendor…</option>
          {vendors.map((v) => <option key={v.id} value={v.id} disabled={!v.email}>{v.name}{v.email ? "" : " (no email)"}</option>)}
        </select>
        <textarea className={inputClass} rows={2} placeholder="Note for the vendor (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        {err && <p className="text-sm text-red">{err}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-border text-sm">Cancel</button>
          <button onClick={send} disabled={busy || !vendorId || chosen.length === 0}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal text-white text-sm disabled:opacity-50">
            <Send size={14} /> {busy ? "Sending…" : `Send ${chosen.length} item(s)`}
          </button>
        </div>
      </div>
    </SimpleModal>
  );
}

function AlertSettings({ settings, onSaved }) {
  const [emails, setEmails] = useState(settings.emails.length ? settings.emails : [""]);
  const [enabled, setEnabled] = useState(settings.enabled);
  const [hour, setHour] = useState(settings.hour);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true); setErr(""); setMsg("");
    try {
      await api.put("/api/stock-mgmt/reorder/settings", { emails: emails.filter((e) => e.trim()), enabled, hour: Number(hour) });
      setMsg("Saved.");
      onSaved();
    } catch (e) { setErr(e.message || "Could not save"); } finally { setBusy(false); }
  }
  async function testNow() {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await api.post("/api/stock-mgmt/reorder/send-alert", {});
      setMsg(r.sent ? `Alert sent to ${r.recipients.join(", ")}.` : r.reason);
    } catch (e) { setErr(e.message || "Could not send"); } finally { setBusy(false); }
  }

  return (
    <div className="bg-white rounded-card border border-border shadow-card p-5">
      <h3 className="font-display font-semibold text-ink mb-1">Reorder alert email</h3>
      <p className="text-xs text-ink-soft mb-4">
        One mail a day listing what is at or below its reorder level, with a link to raise a purchase request.
      </p>

      {emails.map((e, i) => (
        <div key={i} className="flex gap-2 mb-2">
          <input className={inputClass} type="email" placeholder="name@pharmacy.com" value={e}
            onChange={(ev) => setEmails(emails.map((x, j) => (j === i ? ev.target.value : x)))} />
          <button className="p-2 text-ink-soft hover:text-red" title="Remove"
            onClick={() => setEmails(emails.length === 1 ? [""] : emails.filter((_, j) => j !== i))}>
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      <button className="flex items-center gap-1 text-sm text-teal mb-4" onClick={() => setEmails([...emails, ""])}>
        <Plus size={14} /> Add another address
      </button>

      <div className="flex flex-wrap items-center gap-4 mb-4">
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={enabled} onChange={(ev) => setEnabled(ev.target.checked)} /> Send automatically every day
        </label>
        <label className="flex items-center gap-2 text-sm text-ink">
          at
          <select className="rounded-lg border border-border px-2 py-1.5 text-sm" value={hour} onChange={(ev) => setHour(ev.target.value)}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
          </select>
          IST
        </label>
      </div>

      {!settings.email_configured && (
        <p className="text-xs text-amber-700 mb-3">Email is not set up on the server (SMTP settings), so nothing can be sent yet.</p>
      )}
      {settings.last_sent && <p className="text-xs text-ink-soft mb-3">Last sent: {settings.last_sent}</p>}
      {err && <p className="text-sm text-red mb-2">{err}</p>}
      {msg && <p className="text-sm text-green-700 mb-2">{msg}</p>}
      <div className="flex gap-2">
        <button onClick={save} disabled={busy} className="px-4 py-2 rounded-lg bg-teal text-white text-sm disabled:opacity-50">Save</button>
        <button onClick={testNow} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-border text-sm disabled:opacity-50">
          <Mail size={14} /> Send one now
        </button>
      </div>
    </div>
  );
}

export default function ReorderLevel() {
  const [d, setD] = useState(null);
  const [requests, setRequests] = useState([]);
  const [slice, setSlice] = useState(null);
  const [modal, setModal] = useState(false);
  const [flash, setFlash] = useState("");
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");

  const load = () => {
    api.get("/api/stock-mgmt/reorder").then(setD).catch((e) => setErr(e.message));
    api.get("/api/stock-mgmt/reorder/requests").then(setRequests).catch(() => {});
  };
  useEffect(load, []);

  const shown = useMemo(() => (d ? d.rows.filter((r) => !slice || r.status === slice) : []), [d, slice]);
  const needsBuying = useMemo(() => (d ? d.rows.filter((r) => r.status === "out" || r.status === "below") : []), [d]);

  if (!d) return <Layout title="Reorder Level (ROL)">{err ? <p className="text-sm text-red">{err}</p> : <p className="text-sm text-ink-soft">Loading…</p>}</Layout>;

  return (
    <Layout
      title="Reorder Level (ROL)"
      subtitle="Medicines to buy again, by their reorder level"
      action={
        <button onClick={() => setModal(true)} disabled={needsBuying.length === 0}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white text-teal text-sm font-medium disabled:opacity-50">
          <Send size={15} /> Send purchase request
        </button>
      }
    >
      {flash && <p className="text-sm text-green-700 mb-3">{flash}</p>}
      {err && <p className="text-sm text-red mb-3">{err}</p>}

      <div className="grid lg:grid-cols-2 gap-4 mb-5">
        <div className="bg-white rounded-card border border-border shadow-card p-5">
          <h3 className="font-display font-semibold text-ink mb-3">Stock against reorder level</h3>
          <ReorderPie counts={d.counts} selected={slice} onSelect={setSlice} />
          <p className="text-xs text-ink-soft mt-3 text-center">
            {d.not_watched > 0 && `${d.not_watched} medicine(s) have no reorder level set — add one in Medicine Master.`}
          </p>
        </div>
        <AlertSettings settings={d.settings} onSaved={load} />
      </div>

      <div className="bg-white rounded-card border border-border shadow-card mb-5">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <p className="text-sm font-semibold text-ink">
            {slice ? LABEL[slice].label : "All watched medicines"} · {shown.length}
          </p>
          {slice && <button className="text-xs text-teal" onClick={() => setSlice(null)}>Show all</button>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink border-b-2 border-border bg-bg/60">
                <th className="px-4 py-2.5 font-semibold uppercase tracking-wide">Medicine</th>
                <th className="px-4 py-2.5 font-semibold uppercase tracking-wide text-right">In stock</th>
                <th className="px-4 py-2.5 font-semibold uppercase tracking-wide text-right">Reorder level</th>
                <th className="px-4 py-2.5 font-semibold uppercase tracking-wide text-right">Short by</th>
                <th className="px-4 py-2.5 font-semibold uppercase tracking-wide text-right">Suggested order</th>
                <th className="px-4 py-2.5 font-semibold uppercase tracking-wide">Status</th>
                <th className="px-4 py-2.5 font-semibold uppercase tracking-wide">Last supplier</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={7} className="p-6 text-ink-soft">Nothing here.</td></tr>}
              {shown.map((r) => (
                <tr key={r.medicine_id} className="border-b border-border last:border-0">
                  <td className="px-4 py-2.5 text-ink">{r.name}{r.strength ? ` ${r.strength}` : ""}</td>
                  <td className="px-4 py-2.5 text-right">{r.sellable}{r.on_hand !== r.sellable && <span className="text-xs text-ink-soft"> ({r.on_hand} with expired)</span>}</td>
                  <td className="px-4 py-2.5 text-right">{r.reorder_level}</td>
                  <td className="px-4 py-2.5 text-right">{r.shortfall || "—"}</td>
                  <td className="px-4 py-2.5 text-right">{r.suggested_qty || "—"}</td>
                  <td className="px-4 py-2.5"><Badge status={r.status} /></td>
                  <td className="px-4 py-2.5 text-ink-soft">{r.last_vendor_name || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-card border border-border shadow-card p-4 mb-5">
        <p className="text-sm font-semibold text-ink mb-1 flex items-center gap-1.5"><Link2 size={14} /> No-login purchase link</p>
        <p className="text-xs text-ink-soft mb-2">This is the link sent inside the alert email. Anyone with it can raise a purchase request without signing in, so share it only with your own staff.</p>
        <div className="flex gap-2">
          <input readOnly className={`${inputClass} font-mono text-xs`} value={d.link} onFocus={(e) => e.target.select()} />
          <button
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-sm whitespace-nowrap"
            onClick={() => { navigator.clipboard?.writeText(d.link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      <h3 className="text-sm font-semibold text-ink mb-2">Requests sent</h3>
      <div className="bg-white rounded-card border border-border shadow-card divide-y divide-border">
        {requests.length === 0 && <p className="p-6 text-sm text-ink-soft">No purchase request sent yet.</p>}
        {requests.map((r) => (
          <div key={r.id} className="px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-3">
              <span className="font-medium text-ink">{r.vendor_name}</span>
              <span className="text-xs text-ink-soft">{r.vendor_email}</span>
              <span className="ml-auto text-xs text-ink-soft">{dt(r.sent_at)} · by {r.requested_by}</span>
            </div>
            <ul className="text-xs text-ink-soft mt-1 list-disc ml-5">
              {r.items.map((it, i) => <li key={i}>{it}</li>)}
            </ul>
            {r.note && <p className="text-xs text-ink-soft mt-1">Note: {r.note}</p>}
          </div>
        ))}
      </div>

      {modal && (
        <RequestModal rows={needsBuying} vendors={d.vendors} onClose={() => setModal(false)}
          onSent={(m) => { setFlash(m); load(); }} />
      )}
    </Layout>
  );
}

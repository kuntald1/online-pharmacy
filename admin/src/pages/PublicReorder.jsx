import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Send, CheckCircle2, AlertTriangle } from "lucide-react";
import Logo from "../components/Logo";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

// Opened straight from the reorder alert email — no login. The link itself
// is the key, so it only ever shows what is short and lets one request go
// out to one vendor.
export default function PublicReorder() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState({});
  const [qty, setQty] = useState({});
  const [vendorId, setVendorId] = useState("");
  const [note, setNote] = useState("");
  const [who, setWho] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    fetch(`${API_BASE}/api/public/reorder/${token}`)
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error((d && d.detail) || "This link is not working.");
        return d;
      })
      .then((d) => {
        setData(d);
        setPicked(Object.fromEntries(d.rows.map((r) => [r.medicine_id, r.status !== "near"])));
        setQty(Object.fromEntries(d.rows.map((r) => [r.medicine_id, r.suggested_qty || 1])));
      })
      .catch((e) => setErr(e.message));
  }, [token]);

  const chosen = (data?.rows || []).filter((r) => picked[r.medicine_id] && Number(qty[r.medicine_id]) > 0);

  async function send() {
    setBusy(true); setErr("");
    try {
      const res = await fetch(`${API_BASE}/api/public/reorder/${token}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendor_id: Number(vendorId),
          items: chosen.map((r) => ({ medicine_id: r.medicine_id, qty: Number(qty[r.medicine_id]) })),
          note,
          requested_by: who,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error((d && d.detail) || "Could not send");
      setDone(d);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  const input = "w-full border border-border rounded-lg px-3 py-2 text-sm";

  return (
    <div className="min-h-screen bg-bg">
      <div className="bg-teal px-5 py-4">
        <Logo size="md" />
      </div>
      <div className="max-w-2xl mx-auto p-5">
        {!data && !err && <p className="text-sm text-ink-soft">Loading…</p>}

        {err && !data && (
          <div className="bg-white rounded-card border border-border p-6 flex items-start gap-3">
            <AlertTriangle className="text-amber-600 shrink-0" size={20} />
            <div>
              <p className="font-medium text-ink">{err}</p>
              <p className="text-sm text-ink-soft mt-1">Ask the pharmacy to send a fresh reorder alert.</p>
            </div>
          </div>
        )}

        {done && (
          <div className="bg-white rounded-card border border-border p-6 flex items-start gap-3">
            <CheckCircle2 className="text-teal shrink-0" size={20} />
            <div>
              <p className="font-medium text-ink">Request sent to {done.sent_to}</p>
              <p className="text-sm text-ink-soft mt-1">{done.items} item(s). You can close this page.</p>
            </div>
          </div>
        )}

        {data && !done && (
          <div className="space-y-4">
            <div>
              <h1 className="font-display font-semibold text-2xl text-ink">Purchase request</h1>
              <p className="text-sm text-ink-soft">Pick what to order and the vendor to ask.</p>
            </div>

            <div className="bg-white rounded-card border border-border divide-y divide-border">
              {data.rows.length === 0 && <p className="p-6 text-sm text-ink-soft">Nothing is below its reorder level right now.</p>}
              {data.rows.map((r) => (
                <label key={r.medicine_id} className="flex items-center gap-3 p-3 text-sm">
                  <input type="checkbox" checked={!!picked[r.medicine_id]}
                    onChange={(e) => setPicked({ ...picked, [r.medicine_id]: e.target.checked })} />
                  <span className="flex-1">
                    <span className="text-ink">{r.name}{r.strength ? ` ${r.strength}` : ""}</span>
                    <span className="block text-xs text-ink-soft">{r.sellable} in stock · reorder level {r.reorder_level}</span>
                  </span>
                  <input type="number" min="1" className="w-24 rounded border border-border px-2 py-1 text-sm"
                    value={qty[r.medicine_id]} onChange={(e) => setQty({ ...qty, [r.medicine_id]: e.target.value })} />
                </label>
              ))}
            </div>

            <div className="bg-white rounded-card border border-border p-4 space-y-3">
              <select className={input} value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                <option value="">Select vendor…</option>
                {data.vendors.map((v) => <option key={v.id} value={v.id} disabled={!v.has_email}>{v.name}{v.has_email ? "" : " (no email)"}</option>)}
              </select>
              <input className={input} placeholder="Your name" value={who} onChange={(e) => setWho(e.target.value)} />
              <textarea className={input} rows={2} placeholder="Note for the vendor (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
              {err && <p className="text-sm text-red">{err}</p>}
              <button onClick={send} disabled={busy || !vendorId || chosen.length === 0}
                className="w-full flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-teal text-white text-sm font-medium disabled:opacity-50">
                <Send size={15} /> {busy ? "Sending…" : `Send request (${chosen.length} item(s))`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

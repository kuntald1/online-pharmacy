import { useEffect, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import Layout from "../components/Layout";
import { inputClass } from "../components/Field";
import { api } from "../api/client";

const dt = (v) => (v ? new Date(v).toLocaleString("en-IN") : "—");

export default function StockTransfer() {
  const [batches, setBatches] = useState([]);
  const [locs, setLocs] = useState([]);
  const [hist, setHist] = useState([]);
  const [sel, setSel] = useState({});
  const [q, setQ] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => {
    api.get("/api/stock-mgmt/batches").then(setBatches).catch((e) => setErr(e.message));
    api.get("/api/stock-mgmt/locations").then(setLocs).catch(() => {});
    api.get("/api/stock-mgmt/transfers").then(setHist).catch(() => {});
  };
  useEffect(load, []);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return batches.filter((b) => b.current_qty > 0 && (!s || `${b.medicine_name} ${b.batch_no} ${b.location || ""}`.toLowerCase().includes(s)));
  }, [batches, q]);
  const ids = Object.keys(sel).filter((k) => sel[k]).map(Number);

  async function move() {
    setErr(""); setOk(""); setBusy(true);
    try {
      const r = await api.post("/api/stock-mgmt/transfers", { batch_ids: ids, to_location: to, reason });
      setOk(`${r.moved} batch${r.moved === 1 ? "" : "es"} moved to ${to}.`);
      setSel({}); setReason(""); load();
    } catch (e) { setErr(e.message || "Failed"); } finally { setBusy(false); }
  }

  return (
    <Layout title="Stock Transfer" subtitle="Move batches between racks / rooms. Each move is kept in history.">
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-card shadow-card">
          <div className="p-3 border-b border-border">
            <input className={inputClass} placeholder="Search medicine, batch or location…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="max-h-[480px] overflow-y-auto divide-y divide-border">
            {shown.length === 0 && <p className="p-6 text-sm text-ink-soft">No batches with stock.</p>}
            {shown.map((b) => (
              <label key={b.id} className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-bg">
                <input type="checkbox" checked={!!sel[b.id]} onChange={(e) => setSel({ ...sel, [b.id]: e.target.checked })} />
                <span className="flex-1 text-ink">{b.medicine_name} <span className="text-xs text-ink-soft">· Batch {b.batch_no}</span></span>
                <span className="text-xs text-ink-soft">{b.current_qty} units</span>
                <span className="text-xs w-24 text-right text-ink">{b.location || <i className="text-ink-soft">no location</i>}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-card shadow-card p-4 h-fit">
          <p className="text-sm font-medium text-ink mb-3">{ids.length} batch{ids.length === 1 ? "" : "es"} selected</p>
          <select className={inputClass} value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Move to…</option>
            {locs.map((l) => (
              <option key={l.location} value={l.location}>
                {l.location}{l.description ? ` — ${l.description}` : ""}{l.in_master ? "" : " (not in Rack Master)"}
              </option>
            ))}
          </select>
          {locs.length === 0 && (
            <p className="text-xs text-amber-700 mt-2">No racks yet — add them in Rack Master first.</p>
          )}
          <input className={`${inputClass} mt-3`} placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
          {err && <p className="text-sm text-red mt-3">{err}</p>}
          {ok && <p className="text-sm text-green-700 mt-3">{ok}</p>}
          <button onClick={move} disabled={busy || ids.length === 0 || !to.trim()} className="w-full mt-4 px-4 py-2 rounded-lg bg-teal text-white text-sm disabled:opacity-50">
            {busy ? "Moving…" : "Transfer"}
          </button>
          {locs.length > 0 && (
            <div className="mt-5">
              <p className="text-xs font-medium text-ink-soft mb-1.5">Locations</p>
              {locs.map((l) => <p key={l.location} className="text-xs text-ink flex justify-between"><span>{l.location}</span><span className="text-ink-soft">{l.batches} batches · {l.qty} units</span></p>)}
            </div>
          )}
        </div>
      </div>

      <h3 className="text-sm font-semibold text-ink mt-6 mb-2">Transfer history</h3>
      <div className="bg-white rounded-card shadow-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-ink-soft border-b border-border">
            <th className="px-4 py-2">When</th><th>Medicine</th><th>Batch</th><th>Qty</th><th>Move</th><th>Reason</th><th>By</th>
          </tr></thead>
          <tbody>
            {hist.length === 0 && <tr><td colSpan={7} className="p-6 text-ink-soft">No transfers yet.</td></tr>}
            {hist.map((t) => (
              <tr key={t.id} className="border-b border-border last:border-0">
                <td className="px-4 py-2 whitespace-nowrap text-xs">{dt(t.created_at)}</td>
                <td>{t.medicine_name}</td><td>{t.batch_no}</td><td>{t.qty}</td>
                <td className="whitespace-nowrap"><span className="text-ink-soft">{t.from_location || "—"}</span> <ArrowRight size={12} className="inline mx-1" /> {t.to_location}</td>
                <td className="text-xs text-ink-soft">{t.reason || "—"}</td><td className="text-xs">{t.transferred_by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Layout>
  );
}

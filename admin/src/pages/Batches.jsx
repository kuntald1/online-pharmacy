import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import Layout from "../components/Layout";
import DataTable from "../components/DataTable";
import Button from "../components/Button";
import SimpleModal from "../components/SimpleModal";
import { Field, inputClass } from "../components/Field";
import { api } from "../api/client";
import ConfirmModal from "../components/ConfirmModal";

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const BADGE = {
  ok: ["OK", "bg-emerald-100 text-emerald-700"],
  expiring: ["Expiring", "bg-amber-100 text-amber-700"],
  expired: ["Expired", "bg-red-100 text-red-700"],
  no_expiry: ["No expiry", "bg-gray-100 text-gray-500"],
};
const FILTERS = [
  { value: "", label: "All" },
  { value: "ok", label: "OK" },
  { value: "expiring", label: "Expiring" },
  { value: "expired", label: "Expired" },
];
// Expiry is typed the way it is printed on a strip: MM/YYYY, MM-YYYY, MM/YY or Mar-27.
const MONTHS = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
function parseExpiry(text) {
  const t = (text || "").trim().toLowerCase();
  if (!t) return null;
  let m, y;
  let mt = t.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{2}|\d{4})$/);
  if (mt) { m = Number(mt[1]); y = Number(mt[2]); }
  else {
    mt = t.match(/^([a-z]{3})[a-z]*\s*[\/\-.\s]\s*(\d{2}|\d{4})$/);
    if (mt && MONTHS.includes(mt[1])) { m = MONTHS.indexOf(mt[1]) + 1; y = Number(mt[2]); }
  }
  if (!m || m < 1 || m > 12) throw new Error("Enter expiry as MM/YYYY, e.g. 03/2027");
  if (y < 100) y += 2000;
  const last = new Date(y, m, 0).getDate(); // last day of that month
  return `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
}
const fmtExpiry = (iso) => (iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const fmtMonthYear = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : "—");

const num = (v) => (v === "" || v == null ? null : Number(v));

function BatchModal({ batch, medicines, vendors, racks, onVendorAdded, onClose, onSaved }) {
  const [addingVendor, setAddingVendor] = useState(false);
  const [f, setF] = useState({
    medicine_id: batch?.medicine_id ?? "",
    batch_no: batch?.batch_no ?? "",
    mfg_date: batch?.mfg_date ?? "",
    exp_date: fmtExpiry(batch?.exp_date),
    received_qty: batch?.received_qty ?? "",
    current_qty: batch?.current_qty ?? "",
    damaged_qty: batch?.damaged_qty ?? 0,
    vendor_id: batch?.vendor_id ?? "",
    purchase_rate: batch?.purchase_rate ?? "",
    mrp: batch?.mrp ?? "",
    location: batch?.location ?? "",
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr("");
    let expIso;
    try {
      expIso = parseExpiry(f.exp_date);
    } catch (ex) {
      setErr(ex.message);
      return;
    }
    setBusy(true);
    const body = {
      batch_no: f.batch_no,
      mfg_date: f.mfg_date || null,
      exp_date: expIso,
      received_qty: num(f.received_qty) ?? 0,
      damaged_qty: num(f.damaged_qty) ?? 0,
      vendor_id: f.vendor_id ? Number(f.vendor_id) : null,
      purchase_rate: num(f.purchase_rate),
      mrp: num(f.mrp),
      location: f.location,
    };
    try {
      if (batch) {
        body.current_qty = num(f.current_qty) ?? 0;
        await api.patch(`/api/stock-mgmt/batches/${batch.id}`, body);
      } else {
        body.medicine_id = Number(f.medicine_id);
        body.current_qty = num(f.current_qty); // blank = same as received
        await api.post("/api/stock-mgmt/batches", body);
      }
      onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message || "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SimpleModal title={batch ? "Edit batch" : "New batch"} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
          <Field label="Medicine *">
            <select className={inputClass} value={f.medicine_id} onChange={set("medicine_id")} required disabled={!!batch}>
              <option value="">Select…</option>
              {medicines.filter((m) => m.is_active || m.id === batch?.medicine_id).map((m) => (
                <option key={m.id} value={m.id}>{m.name}{m.strength ? ` ${m.strength}` : ""}</option>
              ))}
            </select>
          </Field>
          <Field label="Batch number *"><input className={inputClass} value={f.batch_no} onChange={set("batch_no")} required /></Field>
          <Field label="Manufacturing date"><input type="date" className={inputClass} value={f.mfg_date} onChange={set("mfg_date")} /></Field>
          <Field label="Expiry (MM/YYYY)"><input className={inputClass} value={f.exp_date} onChange={set("exp_date")} placeholder="e.g. 03/2027" /></Field>
          <Field label="Received quantity"><input type="number" min="0" className={inputClass} value={f.received_qty} onChange={set("received_qty")} /></Field>
          <Field label={batch ? "Current quantity" : "Current quantity (blank = same as received)"}>
            <input type="number" min="0" className={inputClass} value={f.current_qty} onChange={set("current_qty")} />
          </Field>
          <Field label="Damaged quantity"><input type="number" min="0" className={inputClass} value={f.damaged_qty} onChange={set("damaged_qty")} /></Field>
          <Field label="Supplier (vendor)">
            <select
              className={inputClass}
              value={f.vendor_id}
              onChange={(e) => (e.target.value === "__new" ? setAddingVendor(true) : set("vendor_id")(e))}
            >
              <option value="">—</option>
              {vendors.filter((v) => v.is_active || v.id === batch?.vendor_id).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              <option value="__new">+ Add new vendor…</option>
            </select>
          </Field>
          <Field label="Purchase rate (₹)"><input type="number" min="0" step="0.01" className={inputClass} value={f.purchase_rate} onChange={set("purchase_rate")} /></Field>
          <Field label="MRP (₹)"><input type="number" min="0" step="0.01" className={inputClass} value={f.mrp} onChange={set("mrp")} /></Field>
          <Field label="Location / rack">
            <select className={inputClass} value={f.location} onChange={set("location")}>
              <option value="">Not set</option>
              {racks.map((r) => <option key={r.id} value={r.name}>{r.name}{r.description ? ` — ${r.description}` : ""}</option>)}
              {f.location && !racks.some((r) => r.name === f.location) && <option value={f.location}>{f.location} (not in Rack Master)</option>}
            </select>
          </Field>
        </div>
        {err && <p className="text-sm text-red mb-3">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
      {addingVendor && (
        <QuickVendorModal
          onClose={() => setAddingVendor(false)}
          onCreated={(v) => { onVendorAdded(v); setF((cur) => ({ ...cur, vendor_id: v.id })); setAddingVendor(false); }}
        />
      )}
    </SimpleModal>
  );
}

function QuickVendorModal({ onClose, onCreated }) {
  const [f, setF] = useState({ name: "", phone: "", gstin: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    e.stopPropagation();
    setErr(""); setBusy(true);
    try {
      const v = await api.post("/api/stock-mgmt/vendors", { name: f.name, phone: f.phone || null, gstin: f.gstin || null });
      onCreated(v);
    } catch (ex) {
      setErr(ex.message || "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SimpleModal title="New vendor" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Vendor name *"><input className={inputClass} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required autoFocus /></Field>
        <Field label="Phone"><input className={inputClass} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="GSTIN"><input className={inputClass} value={f.gstin} onChange={(e) => setF({ ...f, gstin: e.target.value })} /></Field>
        {err && <p className="text-sm text-red mb-3">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Add vendor"}</Button>
        </div>
      </form>
    </SimpleModal>
  );
}

export default function Batches() {
  const [rows, setRows] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [racks, setRacks] = useState([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState(null);
  const [confirm, setConfirm] = useState(null);

  function load() {
    const qs = new URLSearchParams();
    if (search) qs.set("q", search);
    if (status) qs.set("status", status);
    api.get(`/api/stock-mgmt/batches?${qs.toString()}`)
      .then(setRows).catch((e) => setErr(e.message || "Failed to load")).finally(() => setLoading(false));
  }
  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [search, status]);
  useEffect(() => {
    api.get("/api/stock-mgmt/medicines").then(setMedicines).catch(() => {});
    api.get("/api/stock-mgmt/vendors").then(setVendors).catch(() => {});
    api.get("/api/stock-mgmt/racks").then((rs) => setRacks(rs.filter((r) => r.is_active))).catch(() => {});
  }, []);

  async function doDelete(b) {
    setErr("");
    try {
      await api.delete(`/api/stock-mgmt/batches/${b.id}`);
      setConfirm(null);
      load();
    } catch (ex) {
      throw new Error(ex.message || "Failed");
    }
  }

  const columns = [
    { key: "medicine_name", header: "Medicine", render: (r) => <span className="font-medium text-ink">{r.medicine_name}</span> },
    { key: "batch_no", header: "Batch" },
    { key: "mfg_date", header: "MFG", render: (r) => fmtDate(r.mfg_date) },
    { key: "exp_date", header: "EXP", render: (r) => fmtMonthYear(r.exp_date) },
    { key: "received_qty", header: "Received" },
    { key: "current_qty", header: "Current", render: (r) => <span className="font-semibold">{r.current_qty}</span> },
    { key: "supplier", header: "Supplier", render: (r) => r.supplier || "—" },
    { key: "purchase_rate", header: "Rate", render: (r) => (r.purchase_rate != null ? `₹${r.purchase_rate}` : "—") },
    { key: "status", header: "Status", render: (r) => {
      const [label, cls] = BADGE[r.status];
      return <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${cls}`}>{label}</span>;
    } },
    { key: "actions", header: "", render: (r) => (
      <div className="flex gap-1 justify-end">
        <button className="p-2 text-ink-soft hover:text-ink" title="Edit" onClick={() => setModal({ batch: r })}><Pencil size={16} /></button>
        <button className="p-2 text-ink-soft hover:text-red" title="Delete" onClick={() => setConfirm(r)}><Trash2 size={16} /></button>
      </div>
    ) },
  ];

  return (
    <Layout
      title="Batch Management"
      subtitle="Every batch on hand, with expiry and supplier"
      action={
        <div className="flex items-center gap-2">
          <input className="rounded-lg border border-border px-3 py-2 text-sm w-44" placeholder="Medicine or batch…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="flex gap-1 bg-bg rounded-lg p-1">
            {FILTERS.map((x) => (
              <button key={x.value} onClick={() => setStatus(x.value)} className={`px-3 py-1.5 text-xs rounded-md font-medium ${status === x.value ? "bg-white shadow-card text-ink" : "text-ink-soft"}`}>{x.label}</button>
            ))}
          </div>
          <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white text-teal text-sm font-medium" onClick={() => setModal({})}>
            <Plus size={16} /> New batch
          </button>
        </div>
      }
    >
      {err && <p className="text-sm text-red mb-3">{err}</p>}
      {loading ? <p className="text-ink-soft text-sm">Loading…</p> : <DataTable columns={columns} rows={rows} emptyMessage="No batches yet." />}

      {modal && <BatchModal batch={modal.batch} medicines={medicines} vendors={vendors} racks={racks} onVendorAdded={(v) => setVendors((cur) => [...cur, v])} onClose={() => setModal(null)} onSaved={load} />}
      {confirm && (
        <ConfirmModal
          dialog={{
            title: "Delete batch?",
            message: `Batch ${confirm.batch_no} of “${confirm.medicine_name}” (${confirm.current_qty} in stock) will be removed. This cannot be undone.`,
            confirmLabel: "Delete",
            onConfirm: () => doDelete(confirm),
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </Layout>
  );
}

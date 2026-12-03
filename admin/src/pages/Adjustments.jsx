import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import Layout from "../components/Layout";
import DataTable from "../components/DataTable";
import Button from "../components/Button";
import SimpleModal from "../components/SimpleModal";
import { Field, inputClass } from "../components/Field";
import { api } from "../api/client";

const TYPES = [
  { value: "increase", label: "Increase stock", sign: "+", cls: "bg-emerald-100 text-emerald-700" },
  { value: "decrease", label: "Decrease stock", sign: "−", cls: "bg-gray-100 text-gray-600" },
  { value: "damaged", label: "Damaged stock", sign: "−", cls: "bg-amber-100 text-amber-700" },
  { value: "expired", label: "Expired stock", sign: "−", cls: "bg-red-100 text-red-700" },
  { value: "missing", label: "Missing stock", sign: "−", cls: "bg-purple-100 text-purple-700" },
];
const typeInfo = (v) => TYPES.find((t) => t.value === v) || TYPES[1];
const fmtDateTime = (d) =>
  d ? new Date(d.endsWith("Z") ? d : d + "Z").toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

function AdjustmentModal({ medicines, onClose, onSaved }) {
  const [medicineId, setMedicineId] = useState("");
  const [batches, setBatches] = useState([]);
  const [batchId, setBatchId] = useState("");
  const [type, setType] = useState("decrease");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setBatchId("");
    setBatches([]);
    if (medicineId) api.get(`/api/stock-mgmt/batches?medicine_id=${medicineId}`).then(setBatches).catch(() => {});
  }, [medicineId]);

  const batch = batches.find((b) => String(b.id) === String(batchId));

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      await api.post("/api/stock-mgmt/adjustments", {
        batch_id: Number(batchId), adjustment_type: type, quantity: Number(qty), reason,
      });
      onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message || "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SimpleModal title="New stock adjustment" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Medicine *">
          <select className={inputClass} value={medicineId} onChange={(e) => setMedicineId(e.target.value)} required>
            <option value="">Select…</option>
            {medicines.map((m) => <option key={m.id} value={m.id}>{m.name}{m.strength ? ` ${m.strength}` : ""}</option>)}
          </select>
        </Field>
        <Field label="Batch *">
          <select className={inputClass} value={batchId} onChange={(e) => setBatchId(e.target.value)} required disabled={!medicineId}>
            <option value="">{medicineId ? (batches.length ? "Select…" : "No batches for this medicine") : "Select a medicine first"}</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.batch_no} — {b.current_qty} in stock</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-x-4">
          <Field label="Adjustment type *">
            <select className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>
              {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Quantity *">
            <input type="number" min="1" className={inputClass} value={qty} onChange={(e) => setQty(e.target.value)} required />
          </Field>
        </div>
        {batch && qty && (
          <p className="text-xs text-ink-soft -mt-2 mb-3">
            Stock after: <b className="text-ink">{type === "increase" ? batch.current_qty + Number(qty) : batch.current_qty - Number(qty)}</b> (now {batch.current_qty})
          </p>
        )}
        <Field label="Reason *">
          <textarea className={inputClass} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={500} placeholder="e.g. Strips found crushed during shelf check" />
        </Field>
        <p className="text-xs text-ink-soft mb-3">Approved by you. An adjustment cannot be edited or deleted — fix a mistake with an opposite adjustment.</p>
        {err && <p className="text-sm text-red mb-3">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Apply adjustment"}</Button>
        </div>
      </form>
    </SimpleModal>
  );
}

export default function Adjustments() {
  const [rows, setRows] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);

  function load() {
    const qs = new URLSearchParams();
    if (search) qs.set("q", search);
    if (type) qs.set("adjustment_type", type);
    api.get(`/api/stock-mgmt/adjustments?${qs.toString()}`)
      .then(setRows).catch((e) => setErr(e.message || "Failed to load")).finally(() => setLoading(false));
  }
  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [search, type]);
  useEffect(() => {
    api.get("/api/stock-mgmt/medicines").then((m) => setMedicines(m.filter((x) => x.is_active))).catch(() => {});
  }, []);

  const columns = [
    { key: "created_at", header: "Date", render: (r) => fmtDateTime(r.created_at) },
    { key: "medicine_name", header: "Medicine", render: (r) => <span className="font-medium text-ink">{r.medicine_name}</span> },
    { key: "batch_no", header: "Batch" },
    { key: "adjustment_type", header: "Type", render: (r) => {
      const t = typeInfo(r.adjustment_type);
      return <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${t.cls}`}>{t.label.replace(" stock", "")}</span>;
    } },
    { key: "quantity", header: "Qty", render: (r) => <span className="font-semibold">{typeInfo(r.adjustment_type).sign}{r.quantity}</span> },
    { key: "qty_after", header: "Stock", render: (r) => `${r.qty_before} → ${r.qty_after}` },
    { key: "reason", header: "Reason", render: (r) => <span className="text-ink-soft">{r.reason}</span> },
    { key: "approved_by", header: "Approved by" },
  ];

  return (
    <Layout
      title="Stock Adjustment"
      subtitle="Manual corrections — every change is recorded"
      action={
        <div className="flex items-center gap-2">
          <input className="rounded-lg border border-border px-3 py-2 text-sm w-44" placeholder="Medicine or batch…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="rounded-lg border border-border px-3 py-2 text-sm" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white text-teal text-sm font-medium" onClick={() => setOpen(true)}>
            <Plus size={16} /> New adjustment
          </button>
        </div>
      }
    >
      {err && <p className="text-sm text-red mb-3">{err}</p>}
      {loading ? <p className="text-ink-soft text-sm">Loading…</p> : <DataTable columns={columns} rows={rows} emptyMessage="No adjustments yet." />}
      {open && <AdjustmentModal medicines={medicines} onClose={() => setOpen(false)} onSaved={load} />}
    </Layout>
  );
}

import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import Layout from "../components/Layout";
import DataTable from "../components/DataTable";
import Button from "../components/Button";
import SimpleModal from "../components/SimpleModal";
import { Field, inputClass } from "../components/Field";
import { api } from "../api/client";
import ConfirmModal from "../components/ConfirmModal";

const FORMS = ["Tablet", "Capsule", "Syrup", "Injection", "Ointment", "Drops", "Powder", "Other"];
const UNITS = ["Strip", "Box", "Bottle", "Piece", "Vial", "Tube"];
const EMPTY = { name: "", generic_name: "", brand_name: "", category: "", dosage_form: "Tablet", strength: "", manufacturer: "", unit: "Strip", hsn_code: "", reorder_level: 0, reorder_qty: 0, is_active: true };

function MedicineModal({ medicine, onClose, onSaved }) {
  const [f, setF] = useState(medicine ? { ...EMPTY, ...Object.fromEntries(Object.entries(medicine).map(([k, v]) => [k, v ?? ""])) } : EMPTY);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    const body = {
      name: f.name, generic_name: f.generic_name, brand_name: f.brand_name, category: f.category,
      dosage_form: f.dosage_form, strength: f.strength, manufacturer: f.manufacturer, unit: f.unit,
      hsn_code: f.hsn_code, is_active: f.is_active,
      reorder_level: Math.max(0, parseInt(f.reorder_level, 10) || 0),
      reorder_qty: Math.max(0, parseInt(f.reorder_qty, 10) || 0),
    };
    try {
      if (medicine) await api.patch(`/api/stock-mgmt/medicines/${medicine.id}`, body);
      else await api.post("/api/stock-mgmt/medicines", body);
      onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message || "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SimpleModal title={medicine ? "Edit medicine" : "New medicine"} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
          <Field label="Medicine name *"><input className={inputClass} value={f.name} onChange={set("name")} required /></Field>
          <Field label="Generic name"><input className={inputClass} value={f.generic_name} onChange={set("generic_name")} /></Field>
          <Field label="Brand name"><input className={inputClass} value={f.brand_name} onChange={set("brand_name")} /></Field>
          <Field label="Category"><input className={inputClass} value={f.category} onChange={set("category")} placeholder="e.g. Antibiotic" /></Field>
          <Field label="Dosage form">
            <select className={inputClass} value={f.dosage_form} onChange={set("dosage_form")}>
              <option value="">—</option>
              {FORMS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="Strength"><input className={inputClass} value={f.strength} onChange={set("strength")} placeholder="e.g. 500 mg" /></Field>
          <Field label="Manufacturer"><input className={inputClass} value={f.manufacturer} onChange={set("manufacturer")} /></Field>
          <Field label="Unit">
            <select className={inputClass} value={f.unit} onChange={set("unit")}>
              <option value="">—</option>
              {UNITS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="HSN code"><input className={inputClass} value={f.hsn_code} onChange={set("hsn_code")} /></Field>
          <Field label="Reorder level (0 = don't watch)">
            <input type="number" min="0" className={inputClass} value={f.reorder_level} onChange={set("reorder_level")} />
          </Field>
          <Field label="Suggested order qty">
            <input type="number" min="0" className={inputClass} value={f.reorder_qty} onChange={set("reorder_qty")} placeholder="Left at 0, the shortfall is used" />
          </Field>
          <label className="flex items-center gap-2 text-sm text-ink mt-6">
            <input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active
          </label>
        </div>
        {err && <p className="text-sm text-red mb-3">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </SimpleModal>
  );
}

export default function Medicines() {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState(null); // {medicine?}
  const [confirm, setConfirm] = useState(null);

  function load() {
    api.get(`/api/stock-mgmt/medicines?q=${encodeURIComponent(search)}`)
      .then(setRows).catch((e) => setErr(e.message || "Failed to load")).finally(() => setLoading(false));
  }
  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [search]);

  async function doDelete(m) {
    setErr("");
    try {
      await api.delete(`/api/stock-mgmt/medicines/${m.id}`);
      setConfirm(null);
      load();
    } catch (ex) {
      throw new Error(ex.message || "Failed");
    }
  }

  const columns = [
    { key: "name", header: "Medicine", render: (r) => (
      <div>
        <p className="font-medium text-ink">{r.name}</p>
        <p className="text-xs text-ink-soft">{[r.generic_name, r.brand_name].filter(Boolean).join(" · ")}</p>
      </div>
    ) },
    { key: "dosage_form", header: "Form", render: (r) => [r.dosage_form, r.strength].filter(Boolean).join(" ") || "—" },
    { key: "category", header: "Category", render: (r) => r.category || "—" },
    { key: "manufacturer", header: "Manufacturer", render: (r) => r.manufacturer || "—" },
    { key: "unit", header: "Unit", render: (r) => r.unit || "—" },
    { key: "hsn_code", header: "HSN", render: (r) => r.hsn_code || "—" },
    { key: "reorder_level", header: "Reorder level", render: (r) => (r.reorder_level > 0 ? r.reorder_level : <span className="text-ink-soft">not watched</span>) },
    { key: "batch_count", header: "Batches" },
    { key: "is_active", header: "Status", render: (r) => (
      <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${r.is_active ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>
        {r.is_active ? "Active" : "Inactive"}
      </span>
    ) },
    { key: "actions", header: "", render: (r) => (
      <div className="flex gap-1 justify-end">
        <button className="p-2 text-ink-soft hover:text-ink" title="Edit" onClick={() => setModal({ medicine: r })}><Pencil size={16} /></button>
        <button className="p-2 text-ink-soft hover:text-red" title="Delete" onClick={() => setConfirm(r)}><Trash2 size={16} /></button>
      </div>
    ) },
  ];

  return (
    <Layout
      title="Medicine Master"
      subtitle="The list of medicines your stock is tracked against"
      action={
        <div className="flex items-center gap-2">
          <input className="rounded-lg border border-border px-3 py-2 text-sm w-48" placeholder="Search medicine…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white text-teal text-sm font-medium" onClick={() => setModal({})}>
            <Plus size={16} /> New medicine
          </button>
        </div>
      }
    >
      {err && <p className="text-sm text-red mb-3">{err}</p>}
      {loading ? <p className="text-ink-soft text-sm">Loading…</p> : <DataTable columns={columns} rows={rows} emptyMessage="No medicines yet. Add the first one." />}

      {modal && <MedicineModal medicine={modal.medicine} onClose={() => setModal(null)} onSaved={load} />}
      {confirm && (
        <ConfirmModal
          dialog={{
            title: "Delete medicine?",
            message: `“${confirm.name}” will be removed from the master. This cannot be undone.`,
            confirmLabel: "Delete",
            onConfirm: () => doDelete(confirm),
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </Layout>
  );
}

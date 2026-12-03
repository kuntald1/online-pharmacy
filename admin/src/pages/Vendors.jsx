import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import Layout from "../components/Layout";
import DataTable from "../components/DataTable";
import Button from "../components/Button";
import SimpleModal from "../components/SimpleModal";
import { Field, inputClass } from "../components/Field";
import { api } from "../api/client";

const EMPTY = { name: "", contact_person: "", phone: "", email: "", gstin: "", address: "", is_active: true };

function VendorModal({ vendor, onClose, onSaved }) {
  const [f, setF] = useState(vendor ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, vendor[k] ?? (k === "is_active" ? true : "")])) : EMPTY);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      if (vendor) await api.patch(`/api/stock-mgmt/vendors/${vendor.id}`, f);
      else await api.post("/api/stock-mgmt/vendors", f);
      onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message || "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SimpleModal title={vendor ? "Edit vendor" : "New vendor"} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
          <Field label="Vendor name *"><input className={inputClass} value={f.name} onChange={set("name")} required /></Field>
          <Field label="Contact person"><input className={inputClass} value={f.contact_person} onChange={set("contact_person")} /></Field>
          <Field label="Phone"><input className={inputClass} value={f.phone} onChange={set("phone")} /></Field>
          <Field label="Email"><input className={inputClass} value={f.email} onChange={set("email")} /></Field>
          <Field label="GSTIN"><input className={inputClass} value={f.gstin} onChange={set("gstin")} /></Field>
          <label className="flex items-center gap-2 text-sm text-ink mt-6">
            <input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active
          </label>
        </div>
        <Field label="Address"><input className={inputClass} value={f.address} onChange={set("address")} /></Field>
        {err && <p className="text-sm text-red mb-3">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </SimpleModal>
  );
}

export default function Vendors() {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState(null);
  const [confirm, setConfirm] = useState(null);

  function load() {
    api.get(`/api/stock-mgmt/vendors?q=${encodeURIComponent(search)}`)
      .then(setRows).catch((e) => setErr(e.message || "Failed to load")).finally(() => setLoading(false));
  }
  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [search]);

  async function doDelete(v) {
    setErr("");
    try {
      await api.delete(`/api/stock-mgmt/vendors/${v.id}`);
      setConfirm(null);
      load();
    } catch (ex) {
      setConfirm(null);
      setErr(ex.message || "Failed");
    }
  }

  const columns = [
    { key: "name", header: "Vendor", render: (r) => (
      <div>
        <p className="font-medium text-ink">{r.name}</p>
        <p className="text-xs text-ink-soft">{r.contact_person || ""}</p>
      </div>
    ) },
    { key: "phone", header: "Phone", render: (r) => r.phone || "\u2014" },
    { key: "gstin", header: "GSTIN", render: (r) => r.gstin || "\u2014" },
    { key: "address", header: "Address", render: (r) => r.address || "\u2014" },
    { key: "batch_count", header: "Batches" },
    { key: "is_active", header: "Status", render: (r) => (
      <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${r.is_active ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>
        {r.is_active ? "Active" : "Inactive"}
      </span>
    ) },
    { key: "actions", header: "", render: (r) => (
      <div className="flex gap-1 justify-end">
        <button className="p-2 text-ink-soft hover:text-ink" title="Edit" onClick={() => setModal({ vendor: r })}><Pencil size={16} /></button>
        <button className="p-2 text-ink-soft hover:text-red" title="Delete" onClick={() => setConfirm(r)}><Trash2 size={16} /></button>
      </div>
    ) },
  ];

  return (
    <Layout
      title="Vendor Master"
      subtitle="Suppliers and wholesalers you buy medicines from"
      action={
        <div className="flex items-center gap-2">
          <input className="rounded-lg border border-border px-3 py-2 text-sm w-48" placeholder="Search vendor…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white text-teal text-sm font-medium" onClick={() => setModal({})}>
            <Plus size={16} /> New vendor
          </button>
        </div>
      }
    >
      {err && <p className="text-sm text-red mb-3">{err}</p>}
      {loading ? <p className="text-ink-soft text-sm">Loading…</p> : <DataTable columns={columns} rows={rows} emptyMessage="No vendors yet. Add the first one." />}

      {modal && <VendorModal vendor={modal.vendor} onClose={() => setModal(null)} onSaved={load} />}
      {confirm && (
        <SimpleModal title="Delete vendor?" onClose={() => setConfirm(null)}>
          <p className="text-sm text-ink-soft mb-5">“{confirm.name}” will be removed from the vendor master. This cannot be undone.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => doDelete(confirm)}>Delete</Button>
          </div>
        </SimpleModal>
      )}
    </Layout>
  );
}

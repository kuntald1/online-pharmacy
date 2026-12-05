import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import Layout from "../components/Layout";
import DataTable from "../components/DataTable";
import Button from "../components/Button";
import SimpleModal from "../components/SimpleModal";
import ConfirmModal from "../components/ConfirmModal";
import { Field, inputClass } from "../components/Field";
import { api } from "../api/client";

const EMPTY = { name: "", description: "", is_active: true };

function RackModal({ rack, onClose, onSaved }) {
  const [f, setF] = useState(rack ? { name: rack.name, description: rack.description ?? "", is_active: rack.is_active } : EMPTY);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      if (rack) await api.patch(`/api/stock-mgmt/racks/${rack.id}`, f);
      else await api.post("/api/stock-mgmt/racks", f);
      onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message || "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SimpleModal title={rack ? "Edit rack" : "New rack"} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Rack name *">
          <input className={inputClass} value={f.name} onChange={set("name")} placeholder="Rack A-2 / Cold room / Counter" required />
        </Field>
        <Field label="Description">
          <input className={inputClass} value={f.description} onChange={set("description")} placeholder="What is kept here" />
        </Field>
        <label className="flex items-center gap-2 text-sm text-ink mb-4">
          <input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active
        </label>
        {rack && <p className="text-xs text-ink-soft mb-3">Renaming a rack moves every batch in it to the new name.</p>}
        {err && <p className="text-sm text-red mb-3">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </SimpleModal>
  );
}

export default function Racks() {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState(null);
  const [confirm, setConfirm] = useState(null);

  function load() {
    api.get(`/api/stock-mgmt/racks?q=${encodeURIComponent(search)}`)
      .then(setRows).catch((e) => setErr(e.message || "Failed to load")).finally(() => setLoading(false));
  }
  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [search]);

  const columns = [
    { key: "name", header: "Rack", render: (r) => <span className="font-medium text-ink">{r.name}</span> },
    { key: "description", header: "Description", render: (r) => r.description || "—" },
    { key: "batch_count", header: "Batches" },
    { key: "unit_count", header: "Units" },
    { key: "is_active", header: "Status", render: (r) => (
      <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${r.is_active ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>
        {r.is_active ? "Active" : "Inactive"}
      </span>
    ) },
    { key: "actions", header: "", render: (r) => (
      <div className="flex gap-1 justify-end">
        <button className="p-2 text-ink-soft hover:text-ink" title="Edit" onClick={() => setModal({ rack: r })}><Pencil size={16} /></button>
        <button className="p-2 text-ink-soft hover:text-red" title="Delete" onClick={() => setConfirm(r)}><Trash2 size={16} /></button>
      </div>
    ) },
  ];

  return (
    <Layout
      title="Rack Master"
      subtitle="Racks, shelves and rooms stock can be kept in"
      action={
        <div className="flex items-center gap-2">
          <input className="rounded-lg border border-border px-3 py-2 text-sm w-48" placeholder="Search rack…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white text-teal text-sm font-medium" onClick={() => setModal({})}>
            <Plus size={16} /> New rack
          </button>
        </div>
      }
    >
      {err && <p className="text-sm text-red mb-3">{err}</p>}
      {loading ? <p className="text-ink-soft text-sm">Loading…</p> : <DataTable columns={columns} rows={rows} emptyMessage="No racks yet. Add the first one." />}

      {modal && <RackModal rack={modal.rack} onClose={() => setModal(null)} onSaved={load} />}
      {confirm && (
        <ConfirmModal
          dialog={{
            title: "Delete rack?",
            message: `“${confirm.name}” will be removed from the rack master.`,
            confirmLabel: "Delete",
            onConfirm: async () => {
              await api.delete(`/api/stock-mgmt/racks/${confirm.id}`);
              setConfirm(null);
              load();
            },
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </Layout>
  );
}

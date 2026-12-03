import { useState } from "react";
import Button from "./Button";
import SimpleModal from "./SimpleModal";
import { Field, inputClass } from "./Field";
import { api } from "../api/client";

// Small "add a vendor on the spot" box, used wherever a vendor is picked.
export default function QuickVendorModal({ initialName = "", onClose, onCreated }) {
  const [f, setF] = useState({ name: initialName, phone: "", gstin: "" });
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

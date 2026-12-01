import { useEffect, useState } from "react";
import { Plus, KeyRound, Pencil, Copy } from "lucide-react";
import Layout from "../components/Layout";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";

const inputCls = "w-full rounded-lg border border-border px-3 py-2 text-sm";

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-card shadow-card w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display font-semibold text-lg text-ink mb-4">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function PasswordShown({ password, onDone }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <p className="text-sm text-ink-soft mb-2">Share this password with the user. It is shown only once.</p>
      <div className="flex items-center gap-2 bg-bg rounded-lg px-3 py-2 mb-4">
        <code className="flex-1 text-base font-semibold text-ink select-all">{password}</code>
        <button
          className="text-ink-soft hover:text-ink"
          onClick={() => { navigator.clipboard?.writeText(password); setCopied(true); }}
          title="Copy"
        >
          <Copy size={16} />
        </button>
      </div>
      {copied && <p className="text-xs text-teal mb-2">Copied</p>}
      <div className="flex justify-end">
        <button className="px-4 py-2 rounded-lg bg-teal text-white text-sm" onClick={onDone}>Done</button>
      </div>
    </>
  );
}

function CreateModal({ onClose, onCreated }) {
  const [f, setF] = useState({ name: "", phone: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const res = await api.post("/api/admin/staff", {
        name: f.name, phone: f.phone,
        email: f.email.trim() || null,
        password: f.password || null,
      });
      onCreated();
      setShown(res.password);
    } catch (ex) {
      setErr(ex.message || "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={shown ? "User created" : "New user"} onClose={onClose}>
      {shown ? (
        <PasswordShown password={shown} onDone={onClose} />
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <input className={inputCls} placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
          <input className={inputCls} placeholder="Phone (used to log in)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required minLength={8} />
          <input className={inputCls} type="email" placeholder="Email (optional)" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <input className={inputCls} type="text" placeholder="Password (min 6) — leave blank to generate" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} minLength={f.password ? 6 : undefined} />
          {err && <p className="text-sm text-red">{err}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="px-4 py-2 rounded-lg border border-border text-sm" onClick={onClose}>Cancel</button>
            <button disabled={busy} className="px-4 py-2 rounded-lg bg-teal text-white text-sm disabled:opacity-60">{busy ? "Creating…" : "Create user"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function EditModal({ user, onClose, onSaved }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email || "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const body = { name };
      if (email.trim()) body.email = email.trim();
      else if (user.email) body.clear_email = true;
      await api.patch(`/api/admin/staff/${user.id}`, body);
      onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message || "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Edit user" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required />
        <input className={`${inputCls} bg-bg`} value={user.phone} disabled title="Phone is the login ID" />
        <input className={inputCls} type="email" placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} />
        {err && <p className="text-sm text-red">{err}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="px-4 py-2 rounded-lg border border-border text-sm" onClick={onClose}>Cancel</button>
          <button disabled={busy} className="px-4 py-2 rounded-lg bg-teal text-white text-sm disabled:opacity-60">Save</button>
        </div>
      </form>
    </Modal>
  );
}

function ResetModal({ user, onClose }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const res = await api.post(`/api/admin/staff/${user.id}/reset-password`, { new_password: pw || null });
      setShown(res.password);
    } catch (ex) {
      setErr(ex.message || "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Reset password — ${user.name}`} onClose={onClose}>
      {shown ? (
        <PasswordShown password={shown} onDone={onClose} />
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <input className={inputCls} type="text" placeholder="New password (min 6) — leave blank to generate" value={pw} onChange={(e) => setPw(e.target.value)} minLength={pw ? 6 : undefined} />
          {err && <p className="text-sm text-red">{err}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="px-4 py-2 rounded-lg border border-border text-sm" onClick={onClose}>Cancel</button>
            <button disabled={busy} className="px-4 py-2 rounded-lg bg-teal text-white text-sm disabled:opacity-60">Reset password</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default function Users() {
  const { user: me } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState(null); // {type, user?}

  function load() {
    api.get("/api/admin/staff").then(setRows).catch((e) => setErr(e.message || "Failed to load")).finally(() => setLoading(false));
  }
  useEffect(load, []);

  async function toggleActive(u) {
    setErr("");
    try {
      await api.patch(`/api/admin/staff/${u.id}`, { is_active: !u.is_active });
      load();
    } catch (ex) {
      setErr(ex.message || "Failed");
    }
  }

  return (
    <Layout
      title="Users"
      subtitle="Admin logins for the web console and the StockCheck app"
      action={
        <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white text-teal text-sm font-medium" onClick={() => setModal({ type: "create" })}>
          <Plus size={16} /> New user
        </button>
      }
    >
      {err && <p className="text-sm text-red mb-3">{err}</p>}
      {loading ? (
        <p className="text-ink-soft text-sm">Loading…</p>
      ) : (
        <div className="bg-white rounded-card border border-border shadow-card divide-y divide-border">
          {rows.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="flex-1 min-w-[200px]">
                <p className="text-sm font-medium text-ink">
                  {u.name} {me?.id === u.id && <span className="text-xs text-ink-soft">(you)</span>}
                </p>
                <p className="text-xs text-ink-soft">{u.phone}{u.email ? ` · ${u.email}` : ""}</p>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue/10 text-blue font-medium">Admin</span>
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${u.is_active ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>
                {u.is_active ? "Active" : "Disabled"}
              </span>
              <div className="flex items-center gap-1">
                <button className="p-2 text-ink-soft hover:text-ink" title="Edit" onClick={() => setModal({ type: "edit", user: u })}><Pencil size={16} /></button>
                <button className="p-2 text-ink-soft hover:text-ink" title="Reset password" onClick={() => setModal({ type: "reset", user: u })}><KeyRound size={16} /></button>
                {me?.id !== u.id && (
                  <button className="px-2 py-1 text-xs rounded border border-border text-ink-soft hover:text-ink" onClick={() => toggleActive(u)}>
                    {u.is_active ? "Disable" : "Enable"}
                  </button>
                )}
              </div>
            </div>
          ))}
          {rows.length === 0 && <p className="p-5 text-sm text-ink-soft">No users yet.</p>}
        </div>
      )}

      {modal?.type === "create" && <CreateModal onClose={() => setModal(null)} onCreated={load} />}
      {modal?.type === "edit" && <EditModal user={modal.user} onClose={() => setModal(null)} onSaved={load} />}
      {modal?.type === "reset" && <ResetModal user={modal.user} onClose={() => setModal(null)} />}
    </Layout>
  );
}

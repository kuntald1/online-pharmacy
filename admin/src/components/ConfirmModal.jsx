import { useState } from "react";
import { Loader2, Trash2, AlertTriangle } from "lucide-react";

/**
 * Our own confirmation box, used everywhere instead of the browser's
 * confirm(). `onConfirm` may return a promise — the box stays open, with a
 * spinner, until it settles, and shows the server's message if it fails.
 *
 *   const [confirmDialog, setConfirmDialog] = useState(null);
 *   setConfirmDialog({ title, message, confirmLabel: "Delete", onConfirm });
 *   {confirmDialog && <ConfirmModal dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />}
 */
export default function ConfirmModal({ dialog, onClose }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const danger = dialog.tone !== "normal";
  const Icon = danger ? Trash2 : AlertTriangle;

  async function run() {
    setBusy(true);
    setErr("");
    try {
      await dialog.onConfirm();
      onClose();
    } catch (e) {
      setErr(e.message || "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60] p-4" onClick={busy ? undefined : onClose}>
      <div className="bg-white rounded-xl p-6 w-full max-w-sm space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${danger ? "bg-red-100 text-red-600" : "bg-amber-100 text-amber-700"}`}>
            <Icon size={16} />
          </div>
          <div>
            <h3 className="text-base font-semibold text-ink">{dialog.title}</h3>
            <p className="text-sm text-ink-soft mt-1">{dialog.message}</p>
          </div>
        </div>
        {err && <p className="text-sm text-red">{err}</p>}
        <div className="flex items-center justify-end gap-3">
          <button onClick={onClose} disabled={busy} className="text-sm text-ink-soft px-3 py-2">
            {dialog.cancelLabel || "Cancel"}
          </button>
          <button
            onClick={run}
            disabled={busy}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 ${danger ? "bg-red-600" : "bg-teal"}`}
          >
            {busy && <Loader2 size={14} className="animate-spin" />} {dialog.confirmLabel || "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}

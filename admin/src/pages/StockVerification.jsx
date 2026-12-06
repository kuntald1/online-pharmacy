import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Upload, Loader2, FileText, ChevronRight, ScanLine, Pencil, Trash2, AlertTriangle, X, Download, Mail, FileSpreadsheet, Plus, Flag, Search, CalendarDays, Building2 } from "lucide-react";
import Layout from "../components/Layout";
import Button from "../components/Button";
import { api } from "../api/client";
import NotifyVendorModal from "../components/NotifyVendorModal";
import MergeToStockModal from "../components/MergeToStockModal";
import QuickVendorModal from "../components/QuickVendorModal";
import ConfirmModal from "../components/ConfirmModal";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";
// Vendor Master + "add row to invoice" are part of the stock-management build only.
const STOCK_ONLY = import.meta.env.VITE_STOCK_ONLY === "true";

function MergePill({ status }) {
  if (!STOCK_ONLY || !status) return null;
  const m = { not_merged: ["Not merged", "bg-gray-100 text-gray-600"], partly: ["Partly merged", "bg-amber-100 text-amber-800"], merged: ["Merged", "bg-green-100 text-green-700"] }[status];
  return m ? <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${m[1]}`}>{m[0]}</span> : null;
}

const money = (v) => (v === null || v === undefined || v === "" ? "—" : Number(v).toFixed(2));
// "" -> null, otherwise a number (used when sending edited money fields).
const numOrNull = (v) => (String(v).trim() === "" || isNaN(Number(v)) ? null : Number(v));

function PackTypeBadge({ type }) {
  const styles = {
    strip: "bg-teal/10 text-teal-dark",
    bottle: "bg-blue-500/10 text-blue-700",
    unit: "bg-ink-soft/10 text-ink-soft",
    other: "bg-amber-500/10 text-amber-700",
  };
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${styles[type] || styles.other}`}>
      {type}
    </span>
  );
}

// Mirrors the mobile app's Compare screen status styling, so an admin
// looking at the web page and an employee looking at the phone see the
// same colors for the same meaning.
function ScanStatusBadge({ status }) {
  const styles = {
    matched: { bg: "bg-green-100", text: "text-green-800", label: "Matched" },
    short: { bg: "bg-red-100", text: "text-red-800", label: "Short" },
    excess: { bg: "bg-amber-100", text: "text-amber-800", label: "Excess" },
    not_scanned: { bg: "bg-ink-soft/10", text: "text-ink-soft", label: "Not scanned" },
  };
  const style = styles[status] || styles.not_scanned;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${style.bg} ${style.text}`}>
      {style.label}
    </span>
  );
}

// Edit modal — for an invoice row it edits the invoice fields (product,
// Pack, Pack type, batch, exp, invoice qty) AND the scanned count; for a
// scanned-but-not-on-invoice row it edits only the scan data.
function EditRowModal({ row, onSave, onCancel, hasSession }) {
  const isItem = !!row.itemId;
  const [productName, setProductName] = useState(row.productName);
  const [batchNo, setBatchNo] = useState(row.batchNo);
  const [expDate, setExpDate] = useState(row.expDate);
  const [pack, setPack] = useState(row.pack);
  const [packType, setPackType] = useState(row.packType);
  const [invoiceQty, setInvoiceQty] = useState(String(row.invoiceQty));
  const [qty, setQty] = useState(String(row.qty));
  const [mfgDate, setMfgDate] = useState(row.mfgDate || "");
  const [hsn, setHsn] = useState(row.hsn || "");
  const [mrp, setMrp] = useState(row.mrp ?? "");
  const [rate, setRate] = useState(row.rate ?? "");
  const [disc, setDisc] = useState(row.disc ?? "");
  const [taxable, setTaxable] = useState(row.taxable ?? "");
  const [saving, setSaving] = useState(false);

  // Taxable value follows qty x rate less discount, until typed over.
  function recalcTaxable(nextQty, nextRate, nextDisc) {
    const q = Number(nextQty), r = Number(nextRate), d = Number(nextDisc || 0);
    if (nextRate === "" || isNaN(q) || isNaN(r)) return;
    setTaxable((q * r * (1 - d / 100)).toFixed(2));
  }

  async function handleSubmit() {
    if (!batchNo.trim() || (isItem && !productName.trim())) return;
    setSaving(true);
    await onSave({
      productName: productName.trim(),
      batchNo: batchNo.trim(),
      expDate: expDate.trim(),
      pack: pack.trim(),
      packType,
      invoiceQty: Math.max(0, parseInt(invoiceQty, 10) || 0),
      qty: Math.max(0, parseInt(qty, 10) || 0),
      mfgDate: mfgDate.trim(),
      hsn: hsn.trim(),
      mrp: numOrNull(mrp),
      rate: numOrNull(rate),
      disc: numOrNull(disc),
      taxable: numOrNull(taxable),
    });
    setSaving(false);
  }

  const input = "w-full border border-border rounded-lg px-3 py-2 text-sm";
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl p-6 w-full max-w-md space-y-4 max-h-[90vh] overflow-y-auto">
        <h3 className="text-base font-semibold text-ink">{isItem ? "Edit row" : "Edit scanned row"}</h3>

        {(isItem || row.isUnassigned) && (
          <div>
            <label className="text-xs text-ink-soft block mb-1">Product / medicine name</label>
            <input className={input} value={productName} onChange={(e) => setProductName(e.target.value)} />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-ink-soft block mb-1">Batch no.</label>
            <input className={input} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
          </div>
          <div>
            <label className="text-xs text-ink-soft block mb-1">Exp date</label>
            <input className={input} value={expDate} onChange={(e) => setExpDate(e.target.value)} placeholder="MM/YY" />
          </div>
        </div>

        {isItem && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-ink-soft block mb-1">MFG date</label>
              <input className={input} value={mfgDate} onChange={(e) => setMfgDate(e.target.value)} placeholder="Jul 2025" />
            </div>
            <div>
              <label className="text-xs text-ink-soft block mb-1">HSN / SAC</label>
              <input className={input} value={hsn} onChange={(e) => setHsn(e.target.value)} />
            </div>
          </div>
        )}

        {isItem && (
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-ink-soft block mb-1">Pack</label>
              <input className={input} value={pack} onChange={(e) => setPack(e.target.value)} placeholder="10S" />
            </div>
            <div>
              <label className="text-xs text-ink-soft block mb-1">Pack type</label>
              <select className={input} value={packType} onChange={(e) => setPackType(e.target.value)}>
                <option value="strip">strip</option>
                <option value="bottle">bottle</option>
                <option value="unit">unit</option>
                <option value="other">other</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-ink-soft block mb-1">Invoice qty</label>
              <input type="number" min="0" className={input} value={invoiceQty}
                onChange={(e) => { setInvoiceQty(e.target.value); recalcTaxable(e.target.value, rate, disc); }} />
            </div>
          </div>
        )}

        {isItem && (
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="text-xs text-ink-soft block mb-1">MRP</label>
              <input type="number" min="0" step="0.01" className={input} value={mrp} onChange={(e) => setMrp(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-ink-soft block mb-1">Rate</label>
              <input type="number" min="0" step="0.01" className={input} value={rate}
                onChange={(e) => { setRate(e.target.value); recalcTaxable(invoiceQty, e.target.value, disc); }} />
            </div>
            <div>
              <label className="text-xs text-ink-soft block mb-1">Disc %</label>
              <input type="number" min="0" step="0.01" className={input} value={disc}
                onChange={(e) => { setDisc(e.target.value); recalcTaxable(invoiceQty, rate, e.target.value); }} />
            </div>
            <div>
              <label className="text-xs text-ink-soft block mb-1">Taxable</label>
              <input type="number" min="0" step="0.01" className={input} value={taxable} onChange={(e) => setTaxable(e.target.value)} />
            </div>
          </div>
        )}

        <div>
          <label className="text-xs text-ink-soft block mb-1">Scan qty (actual stock counted)</label>
          <input
            type="number"
            min="0"
            className={input}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            disabled={!hasSession}
          />
          {!hasSession && (
            <p className="text-xs text-ink-soft mt-1">Scan qty can be set once scanning has started on the phone.</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button onClick={onCancel} className="text-sm text-ink-soft px-3 py-2" disabled={saving}>
            Cancel
          </button>
          <Button onClick={handleSubmit} disabled={saving || !batchNo.trim()}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// Reasons a row can be missing from the printed invoice. "Other" asks for
// the reason in words.
// <input type="date"> gives "YYYY-MM-DD"; the invoice row keeps DD/MM/YYYY.
function isoToDMY(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || "").trim();
}

const ADD_ROW_REASONS = [
  "Vendor forgot to include this item in the invoice",
  "Free / scheme goods, not billed",
  "Replacement against an earlier short supply",
  "Sample or promotional stock",
  "Item delivered against a separate challan",
  "Other",
];

function AddRowModal({ prefill, onSave, onCancel }) {
  const [f, setF] = useState({
    product_name: prefill.productName || "", batch_no: prefill.batchNo || "", exp_date: prefill.expDate || "",
    mfg_date: "", hsn_code: "", pack: "", pack_type: "strip", qty: String(prefill.qty || ""),
    mrp: "", rate: "", disc_percent: "", taxable_value: "", reason: "",
  });
  const [reasonChoice, setReasonChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const input = "w-full border border-border rounded-lg px-3 py-2 text-sm";
  const ready = f.product_name.trim() && f.batch_no.trim() && Number(f.qty) >= 1 && f.reason.trim();

  async function submit() {
    if (!ready) return;
    setBusy(true); setErr("");
    try {
      await onSave({
        product_name: f.product_name.trim(), batch_no: f.batch_no.trim(), exp_date: f.exp_date.trim(),
        mfg_date: isoToDMY(f.mfg_date), hsn_code: f.hsn_code.trim(), pack: f.pack.trim(), pack_type: f.pack_type,
        qty: Math.max(1, parseInt(f.qty, 10) || 1),
        mrp: numOrNull(f.mrp), rate: numOrNull(f.rate), disc_percent: numOrNull(f.disc_percent), taxable_value: numOrNull(f.taxable_value),
        reason: f.reason.trim(),
      });
    } catch (e) {
      setErr(e.message || "Could not add the row");
      setBusy(false);
    }
  }
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl p-6 w-full max-w-lg space-y-4 max-h-[90vh] overflow-y-auto">
        <div>
          <h3 className="text-base font-semibold text-ink">Add row to this invoice</h3>
          <p className="text-xs text-ink-soft mt-1">For an item the vendor left off the printed invoice. The row is flagged “Manual” for everyone.</p>
        </div>
        <div>
          <label className="text-xs text-ink-soft block mb-1">Product / medicine name *</label>
          <input className={input} value={f.product_name} onChange={set("product_name")} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="text-xs text-ink-soft block mb-1">Batch no. *</label><input className={input} value={f.batch_no} onChange={set("batch_no")} /></div>
          <div><label className="text-xs text-ink-soft block mb-1">Exp date</label><input className={input} value={f.exp_date} onChange={set("exp_date")} placeholder="MM/YYYY" /></div>
          <div>
            <label className="text-xs text-ink-soft block mb-1">MFG date (DD/MM/YYYY)</label>
            <input type="date" className={input} value={f.mfg_date} onChange={set("mfg_date")} />
          </div>
          <div><label className="text-xs text-ink-soft block mb-1">HSN / SAC</label><input className={input} value={f.hsn_code} onChange={set("hsn_code")} /></div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div><label className="text-xs text-ink-soft block mb-1">Pack</label><input className={input} value={f.pack} onChange={set("pack")} placeholder="10S" /></div>
          <div>
            <label className="text-xs text-ink-soft block mb-1">Pack type</label>
            <select className={input} value={f.pack_type} onChange={set("pack_type")}>
              <option value="strip">strip</option><option value="bottle">bottle</option><option value="unit">unit</option><option value="other">other</option>
            </select>
          </div>
          <div><label className="text-xs text-ink-soft block mb-1">Qty received *</label><input type="number" min="1" className={input} value={f.qty} onChange={set("qty")} /></div>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <div><label className="text-xs text-ink-soft block mb-1">MRP</label><input type="number" min="0" step="0.01" className={input} value={f.mrp} onChange={set("mrp")} /></div>
          <div><label className="text-xs text-ink-soft block mb-1">Rate</label><input type="number" min="0" step="0.01" className={input} value={f.rate} onChange={set("rate")} /></div>
          <div><label className="text-xs text-ink-soft block mb-1">Disc %</label><input type="number" min="0" step="0.01" className={input} value={f.disc_percent} onChange={set("disc_percent")} /></div>
          <div><label className="text-xs text-ink-soft block mb-1">Taxable</label><input type="number" min="0" step="0.01" className={input} value={f.taxable_value} onChange={set("taxable_value")} /></div>
        </div>
        <div>
          <label className="text-xs text-ink-soft block mb-1">Reason *</label>
          <select className={input} value={reasonChoice} onChange={(e) => { setReasonChoice(e.target.value); setF((prev) => ({ ...prev, reason: e.target.value === "Other" ? "" : e.target.value })); }}>
            <option value="">Select a reason…</option>
            {ADD_ROW_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          {reasonChoice === "Other" && (
            <textarea className={`${input} mt-2`} rows={2} maxLength={500} value={f.reason} onChange={set("reason")} placeholder="Type the reason" autoFocus />
          )}
        </div>
        {err && <p className="text-sm text-red">{err}</p>}
        <div className="flex items-center justify-end gap-3">
          <button onClick={onCancel} disabled={busy} className="text-sm text-ink-soft px-3 py-2">Cancel</button>
          <Button onClick={submit} disabled={busy || !ready}>{busy ? <Loader2 size={14} className="animate-spin" /> : "Add to invoice"}</Button>
        </div>
      </div>
    </div>
  );
}

function RenameInvoiceModal({ inv, vendors, onVendorAdded, onSave, onCancel }) {
  const [vendorId, setVendorId] = useState(inv.vendor_id ? String(inv.vendor_id) : "");
  const [addingVendor, setAddingVendor] = useState(false);
  const t = (v) => (v === null || v === undefined ? "" : String(v));
  const [f, setF] = useState({
    wholesaler_name: t(inv.wholesaler_name), invoice_no: t(inv.invoice_no), invoice_date: t(inv.invoice_date),
    buyer_name: t(inv.buyer_name), buyer_gstin: t(inv.buyer_gstin), buyer_address: t(inv.buyer_address),
    buyer_phone: t(inv.buyer_phone), place_of_supply: t(inv.place_of_supply),
    taxable_total: t(inv.taxable_total), gst_percent: t(inv.gst_percent), gst_amount: t(inv.gst_amount), total_amount: t(inv.total_amount),
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    if (!f.wholesaler_name.trim()) return;
    setBusy(true); setErr("");
    const amounts = ["taxable_total", "gst_percent", "gst_amount", "total_amount"];
    const body = {
      wholesaler_name: f.wholesaler_name.trim(), invoice_no: f.invoice_no.trim(), invoice_date: f.invoice_date.trim(),
      buyer_name: f.buyer_name.trim(), buyer_gstin: f.buyer_gstin.trim(), buyer_address: f.buyer_address.trim(),
      buyer_phone: f.buyer_phone.trim(), place_of_supply: f.place_of_supply.trim(),
      // A blanked amount is cleared first, then the filled ones re-applied.
      clear_amounts: amounts.some((k) => numOrNull(f[k]) === null && inv[k] !== null && inv[k] !== undefined),
    };
    amounts.forEach((k) => { body[k] = numOrNull(f[k]); });
    if (STOCK_ONLY) {
      if (vendorId) body.vendor_id = Number(vendorId);
      else if (inv.vendor_id) body.clear_vendor = true;
    }
    try { await onSave(body); }
    catch (e) { setErr(e.message || "Could not save"); setBusy(false); }
  }
  const input = "w-full border border-border rounded-lg px-3 py-2 text-sm";
  const field = (k, label, props = {}) => (
    <div>
      <label className="text-xs text-ink-soft block mb-1">{label}</label>
      <input className={input} value={f[k]} onChange={set(k)} {...props} />
    </div>
  );
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl p-6 w-full max-w-lg space-y-4 max-h-[90vh] overflow-y-auto">
        <h3 className="text-base font-semibold text-ink">Edit invoice details</h3>
        {field("wholesaler_name", "Name (wholesaler / seller)")}
        {STOCK_ONLY && (
          <div>
            <label className="text-xs text-ink-soft block mb-1">Vendor (from Vendor Master)</label>
            <select
              className={input}
              value={vendorId}
              onChange={(e) => (e.target.value === "__new" ? setAddingVendor(true) : setVendorId(e.target.value))}
            >
              <option value="">— not linked —</option>
              {vendors.filter((v) => v.is_active || String(v.id) === vendorId).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              <option value="__new">+ Add new vendor…</option>
            </select>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {field("invoice_no", "Invoice no.")}
          {field("invoice_date", "Invoice date")}
        </div>
        <p className="text-xs font-medium text-ink-soft uppercase tracking-wide pt-1">Customer detail</p>
        {field("buyer_name", "M/S (customer name)")}
        <div className="grid grid-cols-2 gap-3">
          {field("buyer_gstin", "GSTIN")}
          {field("buyer_phone", "Phone")}
        </div>
        {field("buyer_address", "Address")}
        {field("place_of_supply", "Place of supply")}
        <p className="text-xs font-medium text-ink-soft uppercase tracking-wide pt-1">Amounts</p>
        <div className="grid grid-cols-2 gap-3">
          {field("taxable_total", "Taxable total", { type: "number", min: "0", step: "0.01" })}
          {field("gst_percent", "GST %", { type: "number", min: "0", step: "0.01" })}
          {field("gst_amount", "GST amount", { type: "number", min: "0", step: "0.01" })}
          {field("total_amount", "Invoice total", { type: "number", min: "0", step: "0.01" })}
        </div>
        {err && <p className="text-sm text-red">{err}</p>}
        <div className="flex items-center justify-end gap-3">
          <button onClick={onCancel} disabled={busy} className="text-sm text-ink-soft px-3 py-2">Cancel</button>
          <Button onClick={submit} disabled={busy || !f.wholesaler_name.trim()}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : "Save"}
          </Button>
        </div>
      </div>
      {addingVendor && (
        <QuickVendorModal
          initialName={f.wholesaler_name}
          onClose={() => setAddingVendor(false)}
          onCreated={(v) => { onVendorAdded(v); setVendorId(String(v.id)); setAddingVendor(false); }}
        />
      )}
    </div>
  );
}

// Dates are shown as DD/MM/YYYY. Invoices often print only a month ("Jul
// 2025" / "07/25"); the first of that month is used then, the same day the
// stock batch stores.
function fmtDMY(text) {
  if (!text) return "";
  const t = String(text).trim();
  let m = t.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (m) return `${m[1].padStart(2, "0")}/${m[2].padStart(2, "0")}/${m[3]}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = parseExpiry(t); // month-year forms, e.g. "Jul 2025"
  if (d) return `01/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  return t;
}

// Parses invoice expiry strings like "4/29", "04/2029", "Mar-27", "MAR 2027"
// into the LAST day of that month — a strip is good through its expiry month.
function parseExpiry(text) {
  if (!text) return null;
  const t = String(text).trim().toUpperCase();
  const months = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
  let m, y;
  let mt = t.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{2,4})$/);
  if (mt) { m = parseInt(mt[1], 10); y = parseInt(mt[2], 10); }
  else {
    mt = t.match(/^([A-Z]{3})[A-Z]*\s*[\/\-.\s]\s*(\d{2,4})$/);
    if (mt) { m = months.indexOf(mt[1]) + 1; y = parseInt(mt[2], 10); }
  }
  if (!m || m < 1 || m > 12 || y == null || Number.isNaN(y)) return null;
  if (y < 100) y += 2000;
  return new Date(y, m, 0, 23, 59, 59); // day 0 of next month = last day of this one
}

function getExpiryState(text) {
  const d = parseExpiry(text);
  if (!d) return null;
  const now = new Date();
  if (d < now) return "expired";
  const soon = new Date(now.getFullYear(), now.getMonth() + 3, now.getDate());
  return d <= soon ? "expiring" : null;
}

// Collects everything that needs attention into one structure — used by
// the discrepancy popup so the list is always derived from the same
// compare data as the main table.
function buildDiscrepancies(invoice, compareResult) {
  const rows = compareResult?.rows || [];
  const byBatch = new Map(rows.map((r) => [(r.batch_no || "").trim().toLowerCase(), r]));
  const missing = [], short = [], excess = [], expired = [], expiring = [];
  for (const item of invoice.line_items) {
    const r = byBatch.get((item.batch_no || "").trim().toLowerCase());
    const base = { product: item.product_name, batch: item.batch_no, exp: item.exp_date, expected: item.qty, scanned: r ? r.scanned_qty : 0 };
    if (!r || r.status === "not_scanned") missing.push(base);
    else if (r.status === "short") short.push({ ...base, diff: item.qty - r.scanned_qty });
    else if (r.status === "excess") excess.push({ ...base, diff: r.scanned_qty - item.qty });
    const ex = getExpiryState(item.exp_date);
    if (ex === "expired") expired.push(base);
    else if (ex === "expiring") expiring.push(base);
  }
  const unexpected = (compareResult?.unexpected_scans || []).map((u) => ({
    product: u.medicine_name || "— unassigned —", batch: u.batch_no, exp: u.exp_date, scanned: u.qty,
  }));
  return { missing, short, excess, expired, expiring, unexpected };
}

function DiscrepancySection({ title, tone, rows, columns, empty, checked, onToggle }) {
  const tones = {
    // Same solid colours as the legend swatches under the main table.
    red: "bg-red-500 text-white border-red-600",
    amber: "bg-amber-400 text-ink border-amber-500",
    purple: "bg-purple-500 text-white border-purple-600",
    gray: "bg-bg text-ink-soft border-border",
  };
  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <label className={`px-4 py-2 text-sm font-medium border-b flex items-center gap-2 cursor-pointer ${tones[tone]}`}>
        <input type="checkbox" checked={checked} onChange={onToggle} title="Include in PDF / email" />
        {title} <span className="font-normal">({rows.length})</span>
      </label>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-xs text-ink-soft">{empty}</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-ink border-b-2 border-border">
              {columns.map((c) => <th key={c.label} className="px-4 py-2 font-semibold uppercase tracking-wide">{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-border last:border-0">
                {columns.map((c) => <td key={c.label} className="px-4 py-2 text-ink">{c.get(r) ?? "—"}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function DiscrepancyModal({ invoice, compareResult, sessionId, onClose }) {
  const d = buildDiscrepancies(invoice, compareResult);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState(null);
  const ALL_KEYS = ["missing", "short", "excess", "unexpected", "expired", "expiring"];
  const [selected, setSelected] = useState(() => new Set(ALL_KEYS));
  const toggle = (k) => setSelected((prev) => { const n = new Set(prev); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const secProps = (k) => ({ checked: selected.has(k), onToggle: () => toggle(k) });

  async function downloadPdf() {
    setBusy("pdf"); setNote(null);
    try {
      const res = await fetch(`${API_BASE}/api/stock/scan-sessions/${sessionId}/discrepancy-report.pdf?sections=${[...selected].join(",")}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("pillpoints_admin_token")}` },
      });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `discrepancy_${invoice.invoice_no || invoice.id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setNote({ error: true, text: err.message });
    } finally { setBusy(""); }
  }

  async function sendMail() {
    setBusy("mail"); setNote(null);
    try {
      const r = await api.post(`/api/stock/scan-sessions/${sessionId}/discrepancy-report/email`, { to_email: email, sections: [...selected] });
      setNote({ error: false, text: `Sent to ${r.sent_to}` });
    } catch (err) {
      setNote({ error: true, text: err.message });
    } finally { setBusy(""); }
  }
  const base = [
    { label: "Product", get: (r) => r.product },
    { label: "Batch", get: (r) => r.batch },
    { label: "Exp", get: (r) => r.exp },
  ];
  const total = d.missing.length + d.short.length + d.excess.length + d.expired.length + d.unexpected.length;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl w-full max-w-3xl max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <p className="text-sm font-medium text-ink">Discrepancy report</p>
            <p className="text-xs text-ink-soft mt-0.5">
              {invoice.wholesaler_name || "Unknown wholesaler"} · Invoice {invoice.invoice_no || "—"} · {total} issue{total === 1 ? "" : "s"}
            </p>
          </div>
          <button onClick={onClose} className="text-ink-soft hover:text-ink"><X size={18} /></button>
        </div>
        {(
          <div className="px-5 py-3 border-b border-border flex flex-wrap items-center gap-2">
            <button onClick={downloadPdf} disabled={!!busy || !sessionId || selected.size === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-sm text-ink hover:bg-bg disabled:opacity-60">
              {busy === "pdf" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Download PDF
            </button>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com"
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-border text-sm" />
            <button onClick={sendMail} disabled={!!busy || !sessionId || selected.size === 0 || !email.includes("@")}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal text-white text-sm disabled:opacity-60">
              {busy === "mail" ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />} Send mail
            </button>
            <p className="w-full text-xs text-ink-soft">Tick the sections to include in the PDF / email.</p>
            {!sessionId && <p className="w-full text-xs text-ink-soft">Available once scanning has started on the phone.</p>}
            {note && <p className={`w-full text-xs ${note.error ? "text-red" : "text-teal-dark"}`}>{note.text}</p>}
          </div>
        )}
        <div className="p-5 space-y-4 overflow-y-auto">
          {!compareResult && <p className="text-sm text-ink-soft">No scanning has started for this invoice yet.</p>}
          <DiscrepancySection {...secProps("missing")} title="Not scanned / missing" tone="gray" rows={d.missing}
            columns={[...base, { label: "Invoice qty", get: (r) => r.expected }]} empty="Nothing missing." />
          <DiscrepancySection {...secProps("short")} title="Under-scanned (less than invoice)" tone="red" rows={d.short}
            columns={[...base, { label: "Invoice", get: (r) => r.expected }, { label: "Scanned", get: (r) => r.scanned }, { label: "Short by", get: (r) => r.diff }]} empty="None." />
          <DiscrepancySection {...secProps("excess")} title="Over-scanned (more than invoice)" tone="amber" rows={d.excess}
            columns={[...base, { label: "Invoice", get: (r) => r.expected }, { label: "Scanned", get: (r) => r.scanned }, { label: "Extra", get: (r) => r.diff }]} empty="None." />
          <DiscrepancySection {...secProps("unexpected")} title="Not on this invoice (new items)" tone="purple" rows={d.unexpected}
            columns={[...base, { label: "Scanned", get: (r) => r.scanned }]} empty="None." />
          <DiscrepancySection {...secProps("expired")} title="Expired" tone="red" rows={d.expired}
            columns={[...base, { label: "Invoice qty", get: (r) => r.expected }]} empty="No expired items." />
          <DiscrepancySection {...secProps("expiring")} title="Expiring within 3 months" tone="amber" rows={d.expiring}
            columns={[...base, { label: "Invoice qty", get: (r) => r.expected }]} empty="None." />
        </div>
      </div>
    </div>
  );
}

// ---- Recent invoices: filters + card list --------------------------------
// invoice_date comes from the extraction as YYYY-MM-DD, but older rows may
// carry DD-MM-YYYY or DD/MM/YYYY; anything unreadable falls back to the day
// the invoice was uploaded.
function invoiceDay(inv) {
  const t = String(inv.invoice_date || "").trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return String(inv.created_at || "").slice(0, 10);
}
const dayLabel = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
const vendorOf = (inv) => inv.vendor_name || inv.wholesaler_name || "Unknown wholesaler";

function InvoiceList({ invoices, loading, openingId, onOpen, onEdit, onDelete }) {
  const [q, setQ] = useState("");
  const [vendor, setVendor] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const vendorNames = [...new Set(invoices.map(vendorOf))].sort((a, b) => a.localeCompare(b));
  const shown = invoices.filter((inv) => {
    const day = invoiceDay(inv);
    if (vendor && vendorOf(inv) !== vendor) return false;
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (q.trim()) {
      const hay = `${inv.invoice_no || ""} ${inv.wholesaler_name || ""} ${inv.vendor_name || ""}`.toLowerCase();
      if (!hay.includes(q.trim().toLowerCase())) return false;
    }
    return true;
  });
  const filtered = q || vendor || from || to;
  const field = "rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:border-teal";

  return (
    <div>
      <div className="flex items-end justify-between mb-3">
        <p className="text-xs font-semibold text-ink-soft uppercase tracking-wider">Recent invoices</p>
        {!loading && <p className="text-xs text-ink-soft">{filtered ? `${shown.length} of ${invoices.length}` : invoices.length} invoice{invoices.length === 1 ? "" : "s"}</p>}
      </div>

      <div className="bg-white rounded-xl border border-border p-3 mb-4 flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-[170px]">
          <span className="block text-[11px] text-ink-soft mb-1">Search</span>
          <span className="relative block">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input className={`${field} w-full pl-8`} placeholder="Invoice no. or name" value={q} onChange={(e) => setQ(e.target.value)} />
          </span>
        </label>
        <label className="min-w-[180px]">
          <span className="block text-[11px] text-ink-soft mb-1">Vendor</span>
          <select className={`${field} w-full`} value={vendor} onChange={(e) => setVendor(e.target.value)}>
            <option value="">All vendors</option>
            {vendorNames.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label>
          <span className="block text-[11px] text-ink-soft mb-1">From</span>
          <input type="date" className={field} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          <span className="block text-[11px] text-ink-soft mb-1">To</span>
          <input type="date" className={field} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
        {filtered && (
          <button onClick={() => { setQ(""); setVendor(""); setFrom(""); setTo(""); }} className="text-xs font-medium text-teal px-2 py-2 hover:underline">
            Clear
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-ink-soft py-4"><Loader2 size={16} className="animate-spin" /> Loading…</div>
      ) : invoices.length === 0 ? (
        <p className="text-sm text-ink-soft py-2">No invoices uploaded yet.</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-ink-soft py-6 text-center bg-white rounded-xl border border-border">No invoice matches these filters.</p>
      ) : (
        <div className="space-y-3">
          {shown.map((inv) => (
            <div key={inv.id} className="group bg-white rounded-xl border border-border hover:border-teal/60 hover:shadow-card transition-all flex items-stretch">
              <button onClick={() => onOpen(inv.id)} disabled={openingId === inv.id} className="flex-1 min-w-0 flex items-center gap-4 p-4 text-left disabled:opacity-60">
                <span className="h-11 w-11 shrink-0 rounded-xl bg-teal-light text-teal flex items-center justify-center"><FileText size={20} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[15px] font-semibold text-ink truncate">{inv.wholesaler_name || "Unknown wholesaler"}</span>
                    <MergePill status={inv.merge_status} />
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-soft">
                    <span className="font-medium text-ink">#{inv.invoice_no || "—"}</span>
                    <span className="inline-flex items-center gap-1"><CalendarDays size={12} />{dayLabel(invoiceDay(inv))}</span>
                    <span>{inv.line_item_count} item{inv.line_item_count === 1 ? "" : "s"}</span>
                    {STOCK_ONLY && inv.vendor_name && <span className="inline-flex items-center gap-1"><Building2 size={12} />{inv.vendor_name}</span>}
                  </span>
                  {inv.manual_item_count > 0 && (
                    <span className="inline-flex items-center gap-1 mt-2 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800" title="Rows added by hand because the vendor left them off the invoice">
                      <Flag size={10} /> {inv.manual_item_count} item{inv.manual_item_count === 1 ? "" : "s"} added manually
                    </span>
                  )}
                </span>
                <span className="text-right shrink-0">
                  {inv.total_amount != null && <span className="block text-base font-semibold text-ink">₹{money(inv.total_amount)}</span>}
                  {openingId === inv.id ? <Loader2 size={16} className="animate-spin text-teal ml-auto mt-1" /> : <ChevronRight size={18} className="text-ink-soft ml-auto mt-1 group-hover:text-teal" />}
                </span>
              </button>
              <div className="flex flex-col justify-center gap-3 px-3 border-l border-border">
                <button onClick={() => onEdit(inv.id)} className="text-ink-soft hover:text-teal" title="Edit invoice details"><Pencil size={14} /></button>
                <button onClick={() => onDelete(inv)} className="text-ink-soft hover:text-red" title="Delete this invoice"><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function StockVerification() {
  const [invoice, setInvoice] = useState(null);
  const [recentInvoices, setRecentInvoices] = useState([]);
  const [loadingRecent, setLoadingRecent] = useState(true);
  const [openingInvoiceId, setOpeningInvoiceId] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [editingRow, setEditingRow] = useState(null);
  const [showDiscrepancies, setShowDiscrepancies] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [vendors, setVendors] = useState([]);
  const [merging, setMerging] = useState(false);
  const [notifying, setNotifying] = useState(false);
  const [addingRow, setAddingRow] = useState(null); // prefill object, {} for a blank form

  // Mobile-app scanning progress for the currently open invoice — lets an
  // admin see what's been scanned on a phone without opening the mobile
  // app themselves. compareResult is the same match/short/excess/
  // not_scanned data the mobile app's Compare screen shows.
  const [scanSession, setScanSession] = useState(null);
  const [compareResult, setCompareResult] = useState(null);
  const [loadingScanProgress, setLoadingScanProgress] = useState(false);

  // Which rows just had their Scan Qty go up. Without this, a scan on the
  // phone changes one number in a table of seventeen and nobody watching
  // the screen can tell which — the poll below refreshes silently by
  // design, so the change is otherwise invisible. Keyed by batch number,
  // the same key the compare rows are matched to line items on.
  const [flashedBatches, setFlashedBatches] = useState(() => new Set());
  const prevScanQtyRef = useRef(null);

  // Loads the recent-invoices list on page load (and again after returning
  // to the upload screen) — this is what lets someone open this page on a
  // different device, or after a refresh, and find an invoice that was
  // already uploaded, instead of seeing a blank upload box every time.
  useEffect(() => {
    if (invoice) return;
    setLoadingRecent(true);
    api.get("/api/stock/invoices")
      .then(setRecentInvoices)
      .catch((err) => setError(err.message))
      .finally(() => setLoadingRecent(false));
  }, [invoice]);

  // Vendor Master list — only needed in the stock-management build.
  useEffect(() => {
    if (!STOCK_ONLY) return;
    api.get("/api/stock-mgmt/vendors").then(setVendors).catch(() => {});
  }, []);

  async function saveNewRow(form) {
    const updated = await api.post(`/api/stock/invoices/${invoice.id}/line-items`, form);
    setInvoice(updated);
    setAddingRow(null);
    await loadScanProgress(invoice.id);
  }

  async function openInvoice(id) {
    setOpeningInvoiceId(id);
    setError("");
    try {
      const data = await api.get(`/api/stock/invoices/${id}`);
      setInvoice(data);
      loadScanProgress(id);
    } catch (err) {
      setError(err.message);
    } finally {
      setOpeningInvoiceId(null);
    }
  }

  // Fetches whether ANY device (mobile app, any employee) has started
  // scanning against this invoice, and if so, the live Compare result —
  // this is what makes mobile-app progress visible on the web admin page.
  // A 404 here just means scanning hasn't started yet, which is a normal,
  // expected state, not an error worth surfacing.
  async function loadScanProgress(invoiceId) {
    setLoadingScanProgress(true);
    setScanSession(null);
    setCompareResult(null);
    setFlashedBatches(new Set());
    prevScanQtyRef.current = null;
    try {
      const session = await api.get(`/api/stock/invoices/${invoiceId}/latest-session`);
      setScanSession(session);
      const compare = await api.get(`/api/stock/scan-sessions/${session.id}/compare`);
      setCompareResult(compare);
      // Seed the baseline WITHOUT flashing: on first open every row would
      // otherwise look like it had just changed.
      prevScanQtyRef.current = buildScanQtyMap(compare);
    } catch {
      // no scan session yet — leave scanSession/compareResult as null
    } finally {
      setLoadingScanProgress(false);
    }
  }

  // Silent version for the live-refresh poll below — updates state
  // without toggling the loading spinner, so the table doesn't flicker
  // every few seconds while an admin is watching it.
  async function refreshScanProgressSilently(invoiceId) {
    try {
      const session = await api.get(`/api/stock/invoices/${invoiceId}/latest-session`);
      setScanSession(session);
      const compare = await api.get(`/api/stock/scan-sessions/${session.id}/compare`);
      setCompareResult(compare);
      flagRowsThatWentUp(compare);
    } catch {
      // scanning may not have started yet, or session hasn't changed — fine either way
    }
  }

  /** Aims the phone at one row, or clears the aim by clicking it again.
   *
   *  The choice is stored on the scan session server-side rather than in
   *  this page's state, because the phone has no other way to learn it —
   *  the two screens are separate devices that only meet at the backend.
   *  The response is the authoritative session, so the row lights up at
   *  once instead of waiting for the next four-second poll. */
  async function toggleRowSelection(item) {
    if (!scanSession) return;
    const nextId = scanSession.selected_line_item_id === item.id ? null : item.id;
    try {
      const updated = await api.patch(
        `/api/stock/scan-sessions/${scanSession.id}/selection`,
        { line_item_id: nextId },
      );
      setScanSession(updated);
    } catch (err) {
      setError(err.message);
    }
  }

  function buildScanQtyMap(compare) {
    const map = new Map();
    for (const row of compare?.rows || []) {
      map.set((row.batch_no || "").trim().toLowerCase(), row.scanned_qty);
    }
    return map;
  }

  /** Compares this poll's quantities against the previous poll's and
   *  briefly highlights any row that went up, so a scan happening on a
   *  phone in someone's hand is visible on the screen across the room.
   *  Only increases count — an edit or delete that lowers a quantity
   *  isn't the "a strip was just counted" event this is signalling. */
  function flagRowsThatWentUp(compare) {
    const next = buildScanQtyMap(compare);
    const prev = prevScanQtyRef.current;
    prevScanQtyRef.current = next;
    if (!prev) return;

    const wentUp = [];
    for (const [batchKey, qty] of next) {
      if (qty > (prev.get(batchKey) ?? 0)) wentUp.push(batchKey);
    }
    if (wentUp.length === 0) return;

    setFlashedBatches((current) => new Set([...current, ...wentUp]));
    window.setTimeout(() => {
      setFlashedBatches((current) => {
        const remaining = new Set(current);
        wentUp.forEach((key) => remaining.delete(key));
        return remaining;
      });
    }, 5000);
  }

  // Custom confirmation box (replaces the browser's confirm()).
  function askConfirm({ title, message, confirmLabel, onConfirm }) {
    setConfirmDialog({ title, message, confirmLabel: confirmLabel || "Delete", onConfirm });
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const res = await fetch(`${API_BASE}/api/stock/invoices/${invoice.id}/export.xlsx`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("pillpoints_admin_token")}` },
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `stock_check_${invoice.invoice_no || invoice.id}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  }

  function askDeleteInvoice(inv) {
    askConfirm({
      title: "Delete this invoice?",
      message: `"${inv.wholesaler_name || "Unknown wholesaler"}" (Invoice ${inv.invoice_no || "—"}) with all ${inv.line_item_count} rows and every scan will be removed. This can't be undone.`,
      onConfirm: async () => {
        await api.delete(`/api/stock/invoices/${inv.id}`);
        setRecentInvoices((list) => list.filter((x) => x.id !== inv.id));
      },
    });
  }

  // The list only has summaries, so fetch the full invoice before editing.
  async function openInvoiceEditor(id) {
    try {
      setRenaming(await api.get(`/api/stock/invoices/${id}`));
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveRename(form) {
    const updated = await api.patch(`/api/stock/invoices/${renaming.id}`, form);
    setRecentInvoices((list) => list.map((x) => (x.id === updated.id ? updated : x)));
    if (invoice && invoice.id === renaming.id) {
      setInvoice(await api.get(`/api/stock/invoices/${renaming.id}`));
    }
    setRenaming(null);
  }

  // Deletes only the scans of a row that is NOT on the invoice (the purple rows).
  function askDeleteScans(batchVariants, label) {
    if (!scanSession || !batchVariants || batchVariants.length === 0) return;
    askConfirm({
      title: "Delete scanned batch?",
      message: `All scans counted for "${label}" will be removed. This can't be undone.`,
      onConfirm: async () => {
        await api.delete(`/api/stock/scan-sessions/${scanSession.id}/scanned-batch`, { batch_variants: batchVariants });
        await loadScanProgress(invoice.id);
      },
    });
  }

  // Deletes an invoice row together with everything scanned for its batch.
  function askDeleteInvoiceRow(item, compareRow) {
    const scanned = compareRow ? compareRow.scanned_qty : 0;
    askConfirm({
      title: "Delete this row?",
      message: `"${item.product_name}" (batch ${item.batch_no || "—"}) will be removed from this invoice${
        scanned > 0 ? `, along with its ${scanned} scanned count${scanned === 1 ? "" : "s"}` : ""
      }. This can't be undone.`,
      onConfirm: async () => {
        await api.delete(`/api/stock/invoices/${invoice.id}/line-items/${item.id}`);
        const fresh = await api.get(`/api/stock/invoices/${invoice.id}`);
        setInvoice(fresh);
        await loadScanProgress(invoice.id);
      },
    });
  }

  // Opens the full-row edit modal, prefilled with whatever's already
  // known — either the existing scan data, or (if nothing's been
  // scanned yet) the invoice's own expected batch/exp as a starting
  // point for a manual entry.
  function openEditModal(row) {
    setEditingRow({
      itemId: row.itemId || null,
      productName: row.productName || "",
      batchVariants: row.batchVariants || [],
      batchNo: row.batchNo || "",
      expDate: row.expDate || "",
      pack: row.pack || "",
      packType: row.packType || "strip",
      mfgDate: row.mfgDate || "", hsn: row.hsn || "",
      mrp: row.mrp ?? null, rate: row.rate ?? null, disc: row.disc ?? null, taxable: row.taxable ?? null,
      invoiceQty: row.invoiceQty ?? 0,
      qty: row.qty ?? 0,
      isUnassigned: row.isUnassigned,
    });
  }

  async function handleSaveEdit(form) {
    try {
      // 1. Invoice row itself (Pack, Pack type, Batch, Exp, Qty...).
      if (editingRow.itemId) {
        const updated = await api.patch(`/api/stock/invoices/${invoice.id}/line-items/${editingRow.itemId}`, {
          product_name: form.productName,
          batch_no: form.batchNo,
          exp_date: form.expDate,
          pack: form.pack,
          pack_type: form.packType,
          qty: form.invoiceQty,
          mfg_date: form.mfgDate,
          hsn_code: form.hsn,
          // A blanked price field is cleared first, then the filled ones re-applied.
          clear_prices:
            (form.mrp === null && editingRow.mrp !== null) || (form.rate === null && editingRow.rate !== null) ||
            (form.disc === null && editingRow.disc !== null) || (form.taxable === null && editingRow.taxable !== null),
          mrp: form.mrp, rate: form.rate, disc_percent: form.disc, taxable_value: form.taxable,
        });
        setInvoice(updated);
      }
      // 2. Scanned count / batch, if a scan session exists. The batch is
      // sent too, so scans already counted follow a corrected batch number.
      const scanChanged =
        form.qty !== editingRow.qty ||
        (editingRow.batchVariants.length > 0 &&
          (form.batchNo !== editingRow.batchNo || form.expDate !== editingRow.expDate));
      if (scanSession && (!editingRow.itemId || scanChanged)) {
        await api.patch(`/api/stock/scan-sessions/${scanSession.id}/scanned-batch`, {
          batch_variants: editingRow.batchVariants,
          new_medicine_name: editingRow.isUnassigned ? form.productName : null,
          new_batch_no: form.batchNo,
          new_exp_date: form.expDate,
          new_qty: form.qty,
        });
      }
      setEditingRow(null);
      await loadScanProgress(invoice.id);
    } catch (err) {
      setError(err.message);
    }
  }


  // Live-refresh — while this invoice is open, poll every 4s so an admin
  // watching the page sees mobile-app scans (from any employee) appear
  // without needing to refresh the browser themselves.
  useEffect(() => {
    if (!invoice) return;
    const interval = setInterval(() => {
      refreshScanProgressSilently(invoice.id);
    }, 4000);
    return () => clearInterval(interval);
  }, [invoice?.id]);

  async function handleUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    setError("");
    setUploading(true);
    setInvoice(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const token = localStorage.getItem("pillpoints_admin_token");
      const res = await fetch(`${API_BASE}/api/stock/invoices/extract`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Couldn't read that invoice");
      setInvoice(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  return (
    <Layout
      title="Stock Verification"
      subtitle="Upload a wholesaler invoice — strip scanning and verification happens in the mobile app"
    >
      {!invoice && (
        <div className="grid gap-6 lg:grid-cols-[340px_1fr] items-start">
          <div className="bg-white rounded-xl border border-border p-6 lg:sticky lg:top-[130px]">
            <label className="flex flex-col items-center justify-center gap-3 border-2 border-dashed border-border rounded-lg py-12 cursor-pointer hover:border-teal transition-colors">
              {uploading ? <Loader2 size={28} className="animate-spin text-teal" /> : <Upload size={28} className="text-ink-soft" />}
              <div className="text-center">
                <p className="text-sm font-medium text-ink">{uploading ? "Reading invoice…" : "Upload wholesaler invoice"}</p>
                <p className="text-xs text-ink-soft mt-1">JPG, PNG, or PDF</p>
              </div>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="hidden"
                onChange={handleUpload}
                disabled={uploading}
              />
            </label>
            {error && <p className="text-red text-sm mt-3">{error}</p>}
          </div>

          <InvoiceList
            invoices={recentInvoices}
            loading={loadingRecent}
            openingId={openingInvoiceId}
            onOpen={openInvoice}
            onEdit={openInvoiceEditor}
            onDelete={askDeleteInvoice}
          />
        </div>
      )}

      {invoice && (
        <div className="space-y-4">
          <button
            onClick={() => setInvoice(null)}
            className="flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink"
          >
            <ArrowLeft size={16} /> Back to invoices
          </button>
          <div className="bg-white rounded-xl border border-border p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink flex items-center gap-2">
                {invoice.wholesaler_name || "Unknown wholesaler"}
                <button onClick={() => setRenaming(invoice)} className="text-ink-soft hover:text-teal" title="Edit invoice details">
                  <Pencil size={13} />
                </button>
              </p>
              <p className="text-xs text-ink-soft mt-0.5">
                Invoice {invoice.invoice_no || "—"} · {invoice.invoice_date || "—"}
              </p>
              {STOCK_ONLY && (
                <p className="text-xs mt-1.5">
                  {invoice.vendor_name ? (
                    <span className="text-ink-soft"><span className="font-medium text-ink">Vendor:</span> {invoice.vendor_name}</span>
                  ) : (
                    <button onClick={() => setRenaming(invoice)} className="text-amber-700 hover:underline">
                      Vendor not linked — choose from Vendor Master
                    </button>
                  )}
                </p>
              )}
              {(invoice.buyer_name || invoice.buyer_gstin || invoice.buyer_address || invoice.buyer_phone || invoice.place_of_supply) && (
                <p className="text-xs text-ink-soft mt-1.5">
                  <span className="font-medium text-ink">Bill to:</span>{" "}
                  {[invoice.buyer_name, invoice.buyer_gstin && `GSTIN ${invoice.buyer_gstin}`, invoice.buyer_address, invoice.buyer_phone, invoice.place_of_supply && `Supply: ${invoice.place_of_supply}`]
                    .filter(Boolean).join(" · ")}
                </p>
              )}
              {(invoice.taxable_total != null || invoice.gst_amount != null || invoice.total_amount != null) && (
                <p className="text-xs text-ink-soft mt-1.5">
                  Taxable <b className="text-ink">₹{money(invoice.taxable_total)}</b>
                  {" · "}GST{invoice.gst_percent != null ? ` (${Number(invoice.gst_percent)}%)` : ""} <b className="text-ink">₹{money(invoice.gst_amount)}</b>
                  {" · "}Total <b className="text-ink">₹{money(invoice.total_amount)}</b>
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {STOCK_ONLY && <MergePill status={invoice.merge_status} />}
              {STOCK_ONLY && (
                <button
                  onClick={() => setMerging(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal text-white text-sm hover:opacity-90"
                  title="Add the scanned quantities to Current Stock (creates a GRN)"
                >
                  Merge to stock
                </button>
              )}
              {STOCK_ONLY && invoice.vendor_id && (
                <button
                  onClick={() => setNotifying(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-sm text-ink hover:bg-bg"
                  title="Record extra / short items in the vendor ledger and notify the vendor"
                >
                  Notify vendor
                </button>
              )}
              {STOCK_ONLY && (
                <button
                  onClick={() => setAddingRow({})}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-sm text-ink hover:bg-bg"
                  title="Add an item the vendor left off the invoice"
                >
                  <Plus size={14} /> Add row
                </button>
              )}
              <button
                onClick={exportExcel}
                disabled={exporting}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-sm text-ink hover:bg-bg disabled:opacity-60"
              >
                {exporting ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />} Export to Excel
              </button>
              <Button variant="secondary" onClick={() => setInvoice(null)}>Upload another</Button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-border p-4 flex items-center gap-3">
            {loadingScanProgress ? (
              <>
                <Loader2 size={16} className="animate-spin text-teal" />
                <p className="text-sm text-ink-soft">Checking mobile scan progress…</p>
              </>
            ) : scanSession ? (
              <>
                <ScanLine size={16} className="text-teal shrink-0" />
                <p className="text-sm text-ink">
                  {scanSession.status === "completed" ? "Scanning completed on mobile" : "Scanning in progress on mobile"}
                  {compareResult && (
                    <span className="text-ink-soft">
                      {" · "}
                      {compareResult.rows.filter((r) => r.status === "matched").length} of {compareResult.rows.length} items matched
                    </span>
                  )}
                </p>
                {/* Says plainly what the phone will accept right now, so
                    nobody has to infer it from a highlighted row. */}
                {(() => {
                  const aimed = invoice.line_items.find(
                    (li) => li.id === scanSession.selected_line_item_id,
                  );
                  return aimed ? (
                    <span className="ml-auto flex items-center gap-2 text-xs">
                      <span className="text-ink-soft">Phone is scanning only</span>
                      <span className="px-2 py-1 rounded bg-blue-light text-blue-dark font-medium">
                        {aimed.product_name}
                      </span>
                      <button
                        onClick={() => toggleRowSelection(aimed)}
                        className="text-ink-soft underline hover:text-ink"
                      >
                        scan any row
                      </button>
                    </span>
                  ) : (
                    <span className="ml-auto text-xs text-ink-soft">
                      Click a strip row to scan only that row
                    </span>
                  );
                })()}
              </>
            ) : (
              <>
                <ScanLine size={16} className="text-ink-soft shrink-0" />
                <p className="text-sm text-ink-soft">No scanning started yet — an employee can begin from the mobile app</p>
              </>
            )}
          </div>

          <div className="bg-white rounded-xl border border-border overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-border text-left text-xs text-ink bg-bg/60">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Product</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Batch</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">MFG</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Exp</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Pack</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Qty</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">MRP</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Rate</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Disc %</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Taxable</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Scan Qty</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Scan status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">Scan attempt</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide">User</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wide"></th>
                </tr>
              </thead>
              <tbody>
                {invoice.line_items.map((item) => {
                  const batchKey = (item.batch_no || "").trim().toLowerCase();
                  const compareRow = compareResult?.rows.find(
                    (r) => (r.batch_no || "").trim().toLowerCase() === batchKey
                  );
                  const justScanned = flashedBatches.has(batchKey);
                  const isAimed = scanSession?.selected_line_item_id === item.id;
                  const selectable = !!scanSession;
                  return (
                    <tr
                      key={item.id}
                      onClick={selectable ? () => toggleRowSelection(item) : undefined}
                      title={selectable ? "Click to scan only this row on the phone" : undefined}
                      className={`border-b border-border last:border-0 transition-colors duration-700 ${
                        justScanned
                          ? "bg-teal-light"
                          : isAimed
                            ? "bg-blue-light shadow-[inset_4px_0_0_0_#1FAFE8]"
                            : selectable
                              ? "hover:bg-bg"
                              : ""
                      } ${
                        !justScanned && !isAimed
                          ? compareRow?.status === "short"
                            ? "bg-red-100 shadow-[inset_4px_0_0_0_#EF4444]"
                            : compareRow?.status === "excess"
                              ? "bg-amber-100 shadow-[inset_4px_0_0_0_#F59E0B]"
                              : ""
                          : ""
                      } ${selectable ? "cursor-pointer" : ""}`}
                    >
                      <td className="px-4 py-3 text-ink">
                        {isAimed ? (
                          <span className="flex items-center gap-2">
                            <span className="text-[10px] font-bold tracking-wide uppercase px-1.5 py-0.5 rounded bg-blue text-white">
                              Scanning
                            </span>
                            <span className="font-semibold text-blue-dark">{item.product_name}</span>
                          </span>
                        ) : (
                          item.product_name
                        )}
                        {item.added_manually && (
                          <span
                            className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 align-middle"
                            title={`Added manually${item.added_by_name ? ` by ${item.added_by_name}` : ""}${item.added_reason ? ` — ${item.added_reason}` : ""}`}
                          >
                            <Flag size={9} /> Manual
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-ink-soft">{item.batch_no || "—"}</td>
                      <td className="px-4 py-3 text-ink-soft whitespace-nowrap">{fmtDMY(item.mfg_date) || "—"}</td>
                      <td className="px-4 py-3 text-ink-soft">
                        {item.exp_date || "—"}
                        {getExpiryState(item.exp_date) === "expired" && (
                          <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-100 text-red-800">EXPIRED</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <PackTypeBadge type={item.pack_type} />
                        <span className="text-xs text-ink-soft ml-1.5">{item.pack}</span>
                      </td>
                      <td className="px-4 py-3 text-ink">{item.qty}</td>
                      <td className="px-4 py-3 text-ink-soft">{money(item.mrp)}</td>
                      <td className="px-4 py-3 text-ink-soft">{money(item.rate)}</td>
                      <td className="px-4 py-3 text-ink-soft">{money(item.disc_percent)}</td>
                      <td className="px-4 py-3 text-ink">{money(item.taxable_value)}</td>
                      <td className="px-4 py-3 text-ink font-medium">
                        {compareRow ? compareRow.scanned_qty : 0}
                        {STOCK_ONLY && item.merged_qty > 0 && (
                          <span className="block text-[11px] font-normal text-green-700">Merged {item.merged_qty}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {compareRow ? (
                          <ScanStatusBadge status={compareRow.status} />
                        ) : (
                          <span className="text-xs text-ink-soft">Not scanned yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-ink-soft">{compareRow?.attempts_taken || "—"}</td>
                      <td className="px-4 py-3 text-ink-soft">{compareRow?.scanned_by_label || "—"}</td>
                      <td className="px-4 py-3">
                        {/* Stops edit/delete from also toggling the row's
                            aim — the whole row is a click target now. */}
                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() =>
                              openEditModal({
                                itemId: item.id,
                                productName: item.product_name,
                                batchVariants: compareRow?.batch_variants || [],
                                batchNo: item.batch_no || "",
                                expDate: item.exp_date || "",
                                pack: item.pack || "",
                                packType: item.pack_type,
                                mfgDate: item.mfg_date, hsn: item.hsn_code,
                                mrp: item.mrp, rate: item.rate, disc: item.disc_percent, taxable: item.taxable_value,
                                invoiceQty: item.qty,
                                qty: compareRow ? compareRow.scanned_qty : 0,
                                isUnassigned: false,
                              })
                            }
                            className="text-ink-soft hover:text-teal"
                            title="Edit this row"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            onClick={() => askDeleteInvoiceRow(item, compareRow)}
                            className="text-ink-soft hover:text-red"
                            title="Delete this row"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {/* Scanned batches that don't match ANY line item on this invoice —
                    e.g. a wrong strip got mixed into the box. Product/Pack are left
                    blank; the Edit button now lets an admin assign a real product
                    name and correct the batch directly, if needed. */}
                {compareResult?.unexpected_scans.map((row, idx) => (
                  <tr key={`unexpected-${idx}`} className="border-b border-border last:border-0 bg-purple-100 shadow-[inset_4px_0_0_0_#8B5CF6]">
                    <td className="px-4 py-3 text-ink-soft italic">{row.medicine_name || "— unassigned —"}</td>
                    <td className="px-4 py-3 text-ink">{row.batch_no || "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">—</td>
                    <td className="px-4 py-3 text-ink-soft">{row.exp_date || "—"}</td>
                    {[0, 1, 2, 3, 4, 5].map((n) => <td key={n} className="px-4 py-3 text-ink-soft">—</td>)}
                    <td className="px-4 py-3 text-ink font-medium">{row.qty}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-800">
                        New · not on invoice
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{row.attempts_taken || "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{row.scanned_by_label || "—"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {STOCK_ONLY && (
                          <button
                            onClick={() => setAddingRow({ productName: row.medicine_name, batchNo: row.batch_no, expDate: row.exp_date, qty: row.qty })}
                            className="text-[11px] font-medium px-2 py-1 rounded bg-purple-600 text-white hover:bg-purple-700 whitespace-nowrap"
                            title="Add this item to the invoice (vendor left it off)"
                          >
                            Add to invoice
                          </button>
                        )}
                        <button
                          onClick={() =>
                            openEditModal({
                              productName: row.medicine_name,
                              batchVariants: row.batch_variants,
                              batchNo: row.batch_no,
                              expDate: row.exp_date,
                              qty: row.qty,
                              isUnassigned: true,
                            })
                          }
                          className="text-ink-soft hover:text-teal"
                          title="Edit this row"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => askDeleteScans(row.batch_variants, row.batch_no)}
                          className="text-ink-soft hover:text-red"
                          title="Delete this scanned batch"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-soft">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 rounded bg-red-500" />Under-scanned</span>
              <span className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 rounded bg-amber-400" />Over-scanned</span>
              <span className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 rounded bg-purple-500" />New, not on invoice</span>
            </div>
            <button
              onClick={() => setShowDiscrepancies(true)}
              className="flex items-center gap-1.5 text-sm text-teal-dark underline hover:text-teal"
            >
              <AlertTriangle size={14} /> View discrepancy report
            </button>
          </div>
          {error && <p className="text-red text-sm">{error}</p>}
        </div>
      )}

      {showDiscrepancies && invoice && (
        <DiscrepancyModal invoice={invoice} compareResult={compareResult} sessionId={scanSession?.id} onClose={() => setShowDiscrepancies(false)} />
      )}

      {editingRow && (
        <EditRowModal row={editingRow} hasSession={!!scanSession} onCancel={() => setEditingRow(null)} onSave={handleSaveEdit} />
      )}

      {renaming && (
        <RenameInvoiceModal
          inv={renaming}
          vendors={vendors}
          onVendorAdded={(v) => setVendors((cur) => [...cur, v])}
          onSave={saveRename}
          onCancel={() => setRenaming(null)}
        />
      )}
      {notifying && <NotifyVendorModal invoiceId={invoice.id} onClose={() => setNotifying(false)} />}
      {merging && (
        <MergeToStockModal
          invoiceId={invoice.id}
          onClose={() => setMerging(false)}
          onDone={() => openInvoice(invoice.id)}
        />
      )}
      {addingRow && <AddRowModal prefill={addingRow} onSave={saveNewRow} onCancel={() => setAddingRow(null)} />}

      {confirmDialog && <ConfirmModal dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />}
    </Layout>
  );
}

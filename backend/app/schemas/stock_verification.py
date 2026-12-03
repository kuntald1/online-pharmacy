from datetime import datetime
from pydantic import BaseModel


class InvoiceLineItemOut(BaseModel):
    id: int
    product_name: str
    batch_no: str | None = None
    exp_date: str | None = None
    pack: str
    pack_type: str
    tablets_per_strip: int | None = None
    qty: int
    is_verified: bool
    mfg_date: str | None = None
    hsn_code: str | None = None
    mrp: float | None = None
    rate: float | None = None
    disc_percent: float | None = None
    taxable_value: float | None = None
    added_manually: bool = False
    added_reason: str | None = None
    added_by_name: str | None = None
    added_at: datetime | None = None
    merged_qty: int = 0

    class Config:
        from_attributes = True


class InvoiceOut(BaseModel):
    id: int
    wholesaler_name: str | None = None
    invoice_no: str | None = None
    invoice_date: str | None = None
    buyer_name: str | None = None
    buyer_gstin: str | None = None
    buyer_address: str | None = None
    buyer_phone: str | None = None
    place_of_supply: str | None = None
    taxable_total: float | None = None
    gst_percent: float | None = None
    gst_amount: float | None = None
    total_amount: float | None = None
    vendor_id: int | None = None
    vendor_name: str | None = None
    merge_status: str = "not_merged"
    created_at: datetime
    line_items: list[InvoiceLineItemOut] = []

    class Config:
        from_attributes = True


class InvoiceSummaryOut(BaseModel):
    """Lightweight — used for the 'recent invoices' list, without the full
    line-item table, so opening the Stock Verification page doesn't pull
    every line item of every invoice just to render a list of names."""
    id: int
    wholesaler_name: str | None = None
    invoice_no: str | None = None
    invoice_date: str | None = None
    created_at: datetime
    line_item_count: int
    total_amount: float | None = None
    vendor_id: int | None = None
    vendor_name: str | None = None
    manual_item_count: int = 0
    merge_status: str = "not_merged"

    class Config:
        from_attributes = True


class ScanSessionOut(BaseModel):
    """No expected_qty/scanned_qty anymore — a session now spans the whole
    invoice, potentially many medicines and batches, so there's no single
    running count to show. The grouped rows (GroupedScanRowOut, below) are
    what the client polls/displays live instead."""
    id: int
    invoice_id: int
    status: str
    created_at: datetime
    completed_at: datetime | None = None

    # The line item this caller has aimed the phone at, or None for free
    # scanning. Deliberately NOT a straight copy of the column: a session
    # is shared between employees, so the route masks another user's
    # selection to None rather than letting it constrain this caller.
    # See session_out() in api/routes/stock_verification.py.
    selected_line_item_id: int | None = None

    class Config:
        from_attributes = True


class SelectLineItemIn(BaseModel):
    """Aims the phone at one invoice line, or clears the aim. None means
    free scanning: every line on the invoice is a candidate again."""
    line_item_id: int | None = None


class StripScanOut(BaseModel):
    id: int
    sequence_no: int
    extracted_medicine_name: str | None = None
    extracted_batch_no: str | None = None
    extracted_mfg_date: str | None = None
    extracted_exp_date: str | None = None
    confidence: str | None = None
    ocr_status: str
    scanned_at: datetime

    class Config:
        from_attributes = True


class GroupedScanRowOut(BaseModel):
    """One row of the live 'Medicine X / Batch Y / Qty N' table — computed
    by grouping accepted strip scans, not a persisted row itself."""
    medicine_name: str | None = None
    batch_no: str | None = None
    mfg_date: str | None = None
    exp_date: str | None = None
    qty: int
    confidence: str | None = None
    attempts_taken: int = 0  # total capture attempts across every scan in this group — the "Scan Attempt" column
    scanned_by_label: str | None = None  # name/initial of whoever made the most recent scan in this group
    batch_variants: list[str] = []  # every distinct raw OCR string that got fuzzy-merged into this row — needed to target Edit/Delete at exactly the right underlying records


class ManualStripScanIn(BaseModel):
    """What the mobile app sends after its own free, on-device OCR (ML
    Kit) has already read the strip — no image, no Claude call, just the
    text fields the employee has reviewed and confirmed."""
    medicine_name: str | None = None
    batch_no: str | None = None
    mfg_date: str | None = None
    exp_date: str | None = None
    attempts_taken: int = 1  # how many camera captures it took to get here (auto-detect retries count as one "attempt" each)


class StripScanResultOut(BaseModel):
    """Returned after each scan-strip call: the individual scan that was
    just recorded, plus the freshly recomputed grouped table — this is
    all the mobile app needs to update both the scan log and the live
    Qty table in one response."""
    scan: StripScanOut
    grouped_rows: list[GroupedScanRowOut]


class CompareRowOut(BaseModel):
    product_name: str
    batch_no: str | None = None
    expected_qty: int
    scanned_qty: int
    status: str  # matched | short | excess | not_scanned
    attempts_taken: int = 0
    scanned_by_label: str | None = None
    batch_variants: list[str] = []  # same purpose as on GroupedScanRowOut — lets the web admin Edit/Delete this row's underlying scans


class CompareResultOut(BaseModel):
    session_id: int
    invoice_id: int
    rows: list[CompareRowOut]
    unexpected_scans: list[GroupedScanRowOut]  # scanned batches that don't belong to any line item on this invoice


class DeleteScannedBatchIn(BaseModel):
    batch_variants: list[str]  # from GroupedScanRowOut/CompareRowOut.batch_variants — identifies exactly which underlying scans to remove


class EditScannedBatchIn(BaseModel):
    batch_variants: list[str] = []  # empty = this line item had no scans yet; edit becomes a manual create
    new_medicine_name: str | None = None
    new_batch_no: str
    new_exp_date: str | None = None
    new_qty: int | None = None  # if given and different from current count, rows are added/removed to match


class LineItemUpdateIn(BaseModel):
    """Admin correction of one invoice row — e.g. the AI misread Pack or
    Batch. Only the fields sent are changed."""
    product_name: str | None = None
    batch_no: str | None = None
    exp_date: str | None = None
    pack: str | None = None
    pack_type: str | None = None  # strip | bottle | unit | other
    qty: int | None = None
    mfg_date: str | None = None
    hsn_code: str | None = None
    mrp: float | None = None
    rate: float | None = None
    disc_percent: float | None = None
    taxable_value: float | None = None
    # Send true to blank a money field (None alone means "not sent").
    clear_prices: bool = False


class InvoiceRenameIn(BaseModel):
    """Header edit. Text fields: '' clears. Money fields: only changed when
    sent; send clear_amounts=true to blank all four."""
    wholesaler_name: str | None = None
    invoice_no: str | None = None
    invoice_date: str | None = None
    buyer_name: str | None = None
    buyer_gstin: str | None = None
    buyer_address: str | None = None
    buyer_phone: str | None = None
    place_of_supply: str | None = None
    taxable_total: float | None = None
    gst_percent: float | None = None
    gst_amount: float | None = None
    total_amount: float | None = None
    clear_amounts: bool = False
    # Vendor Master link: send vendor_id to set it, clear_vendor to unlink.
    vendor_id: int | None = None
    clear_vendor: bool = False


class LineItemCreateIn(BaseModel):
    """A row added by hand because the vendor left it off the invoice.
    `reason` is mandatory — it is shown next to the row's Manual flag."""
    product_name: str
    batch_no: str
    exp_date: str | None = None
    pack: str | None = None
    pack_type: str = "strip"
    qty: int
    mfg_date: str | None = None
    hsn_code: str | None = None
    mrp: float | None = None
    rate: float | None = None
    disc_percent: float | None = None
    taxable_value: float | None = None
    reason: str

from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Response
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.user import User
from app.models.stock_verification import ScanSession, StripScanRecord
from app.models.invoice import Invoice, InvoiceLineItem
from app.models.stock_management import Vendor
from app.models.enums import PackType, ScanSessionStatus
from app.schemas.stock_verification import (
    InvoiceOut, InvoiceSummaryOut, ScanSessionOut, StripScanResultOut,
    GroupedScanRowOut, CompareResultOut, ManualStripScanIn,
    DeleteScannedBatchIn, EditScannedBatchIn, SelectLineItemIn, LineItemUpdateIn, InvoiceRenameIn, LineItemCreateIn,
)
from app.services.stock_verification_extraction import extract_and_save_invoice_for_verification, StockVerificationInvoiceExtractionError
from app.services.strip_scan import (
    get_grouped_scan_rows, compare_session, save_manual_scan,
    delete_scanned_batch, edit_scanned_batch, StripScanError,
)
from app.services.stock_export import build_invoice_xlsx
from app.api.deps import get_current_user, require_admin
from app.services.discrepancy_report import filter_sections, build_report, render_pdf, send_report_email, EmailNotConfigured

router = APIRouter(prefix="/api/stock", tags=["stock-verification"])

ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"}


def session_out(session: ScanSession, user: User) -> ScanSessionOut:
    """Serializes a session FOR ONE CALLER.

    Every ScanSessionOut goes through here rather than being returned
    straight from the ORM, because the selected line item is per-user
    even though the session is shared. A session is deliberately joined
    rather than duplicated (see start_scan_session), so two employees
    can be scanning one invoice at the same time; if employee A aims the
    web page at one row, employee B's phone must not quietly start
    rejecting every strip that isn't that row. So A sees the selection
    and B sees None, which lands B in ordinary free-scan mode."""
    return ScanSessionOut(
        id=session.id,
        invoice_id=session.invoice_id,
        status=session.status.value if hasattr(session.status, "value") else session.status,
        created_at=session.created_at,
        completed_at=session.completed_at,
        selected_line_item_id=(
            session.selected_line_item_id
            if session.selected_by_user_id == user.id
            else None
        ),
    )
MAX_FILE_SIZE = 15 * 1024 * 1024  # 15MB


def _norm_name(text: str | None) -> str:
    """'M/s Swastik Scientific' and 'SWASTIK SCIENTIFIC.' compare equal."""
    import re
    t = (text or "").lower()
    t = re.sub(r"\bm\s*/\s*s\b", " ", t)
    return re.sub(r"[^a-z0-9]+", " ", t).strip()


def _match_vendor(db: Session, wholesaler_name: str | None) -> Vendor | None:
    """Finds the Vendor Master entry for the name printed on an invoice:
    an exact match on the normalised name, else a single unambiguous
    'one contains the other' match. Anything unclear returns None so the
    user picks the vendor themselves."""
    target = _norm_name(wholesaler_name)
    if not target:
        return None
    vendors = db.query(Vendor).filter(Vendor.is_active.is_(True)).all()
    exact = [v for v in vendors if _norm_name(v.name) == target]
    if len(exact) == 1:
        return exact[0]
    if exact:
        return None
    loose = [v for v in vendors if _norm_name(v.name) and (_norm_name(v.name) in target or target in _norm_name(v.name))]
    return loose[0] if len(loose) == 1 else None


def _summary(inv: Invoice) -> InvoiceSummaryOut:
    return InvoiceSummaryOut(
        id=inv.id,
        wholesaler_name=inv.wholesaler_name,
        invoice_no=inv.invoice_no,
        invoice_date=inv.invoice_date,
        created_at=inv.created_at,
        line_item_count=len(inv.line_items),
        total_amount=float(inv.total_amount) if inv.total_amount is not None else None,
        vendor_id=inv.vendor_id,
        vendor_name=inv.vendor_name,
        manual_item_count=sum(1 for li in inv.line_items if li.added_manually),
        merge_status=inv.merge_status,
    )


@router.get("/dashboard")
def stock_dashboard(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Numbers for the stock-only admin dashboard. Read-only; nothing
    here is used by the full (storefront) dashboard."""
    from app.services.discrepancy_report import _expiry_state

    invoices = db.query(Invoice).options(joinedload(Invoice.line_items)).order_by(Invoice.created_at.desc()).all()
    sessions = db.query(ScanSession).order_by(ScanSession.created_at.desc()).all()

    latest_by_invoice: dict[int, ScanSession] = {}
    for s in sessions:  # newest first, so first one seen wins
        latest_by_invoice.setdefault(s.invoice_id, s)

    expired = expiring = 0
    for inv in invoices:
        for li in inv.line_items:
            st = _expiry_state(li.exp_date)
            if st == "expired":
                expired += 1
            elif st == "expiring":
                expiring += 1

    recent = []
    in_progress = completed = with_issues = 0
    for inv in invoices:
        sess = latest_by_invoice.get(inv.id)
        status = "not_started"
        short = excess = missing = unexpected = 0
        if sess:
            status = sess.status.value if hasattr(sess.status, "value") else sess.status
            try:
                cmp = compare_session(db, sess.id)
                for r in cmp["rows"]:
                    if r["status"] == "short":
                        short += 1
                    elif r["status"] == "excess":
                        excess += 1
                    elif r["status"] == "not_scanned":
                        missing += 1
                unexpected = len(cmp["unexpected_scans"])
            except StripScanError:
                pass
        if status == "in_progress":
            in_progress += 1
        elif status == "completed":
            completed += 1
        if short or excess or missing or unexpected:
            with_issues += 1
        if len(recent) < 8:
            recent.append({
                "id": inv.id,
                "wholesaler_name": inv.wholesaler_name,
                "invoice_no": inv.invoice_no,
                "created_at": inv.created_at,
                "line_item_count": len(inv.line_items),
                "total_amount": float(inv.total_amount) if inv.total_amount is not None else None,
                "status": status,
                "short": short, "excess": excess, "missing": missing, "unexpected": unexpected,
            })

    strips = db.query(func.count(StripScanRecord.id)).scalar() or 0
    total_value = sum(float(i.total_amount) for i in invoices if i.total_amount is not None)

    # Activity for the charts, in Indian time (stored timestamps are UTC).
    ist = timedelta(hours=5, minutes=30)
    now_ist = datetime.utcnow() + ist
    this_monday = (now_ist - timedelta(days=now_ist.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    first_monday = this_monday - timedelta(weeks=8)
    weekly = [{"week_start": (first_monday + timedelta(weeks=i)).date().isoformat(), "invoices": 0, "strips": 0} for i in range(9)]

    def _week_idx(dt):
        i = int(((dt + ist) - first_monday).days // 7)
        return i if 0 <= i < 9 else None

    for (created,) in db.query(Invoice.created_at).filter(Invoice.created_at >= first_monday - ist).all():
        i = _week_idx(created)
        if i is not None:
            weekly[i]["invoices"] += 1
    by_hour = [0] * 24
    hour_cutoff = datetime.utcnow() - timedelta(days=30)
    for (scanned,) in db.query(StripScanRecord.scanned_at).filter(StripScanRecord.scanned_at >= first_monday - ist).all():
        i = _week_idx(scanned)
        if i is not None:
            weekly[i]["strips"] += 1
        if scanned >= hour_cutoff:
            by_hour[(scanned + ist).hour] += 1
    peak_hour = max(range(24), key=lambda h: by_hour[h]) if any(by_hour) else None

    return {
        "weekly": weekly,
        "by_hour": by_hour,
        "peak_hour": peak_hour,
        "invoice_count": len(invoices),
        "invoice_value": total_value,
        "not_started": len(invoices) - in_progress - completed,
        "in_progress": in_progress,
        "completed": completed,
        "with_issues": with_issues,
        "strips_scanned": strips,
        "expired_items": expired,
        "expiring_items": expiring,
        "recent": recent,
    }


@router.post("/invoices/extract", response_model=InvoiceOut)
async def upload_invoice(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Staff-only — uploads and parses a wholesaler invoice into expected
    product/batch/qty rows. This is the "target" data strip scanning gets
    reconciled against."""
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {file.content_type}")

    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File is too large (max 15MB)")

    try:
        invoice = extract_and_save_invoice_for_verification(db, admin.id, contents, file.content_type)
    except StockVerificationInvoiceExtractionError as e:
        raise HTTPException(status_code=422, detail=str(e))

    vendor = _match_vendor(db, invoice.wholesaler_name)
    if vendor:
        invoice.vendor_id = vendor.id
        db.commit()
        db.refresh(invoice)
    return invoice


@router.get("/invoices", response_model=list[InvoiceSummaryOut])
def list_invoices(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Recent invoices, newest first — lets an employee open the mobile
    app on their own device and find the right invoice to scan against."""
    invoices = (
        db.query(Invoice)
        .options(joinedload(Invoice.line_items), joinedload(Invoice.vendor))
        .order_by(Invoice.created_at.desc())
        .limit(50)
        .all()
    )
    return [_summary(inv) for inv in invoices]


@router.get("/invoices/{invoice_id}", response_model=InvoiceOut)
def get_invoice(
    invoice_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    invoice = (
        db.query(Invoice)
        .options(joinedload(Invoice.line_items))
        .filter(Invoice.id == invoice_id)
        .first()
    )
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return invoice


@router.post("/invoices/{invoice_id}/scan-sessions", response_model=ScanSessionOut)
def start_scan_session(
    invoice_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Starts (or JOINS) a free-form scanning session for one invoice.
    Deliberately shared, not per-employee: if another employee already
    has an in-progress session for this same invoice, this returns THAT
    session rather than creating a new isolated one — so Employee A and
    Employee B scanning the same box's strips both contribute to the same
    running Medicine+Batch+Qty table, instead of each seeing only their
    own scans. The row lock in save_manual_scan (strip_scan.py) is what
    keeps two employees scanning at the exact same moment from stepping
    on each other's sequence numbers."""
    invoice = db.get(Invoice, invoice_id)
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    # Deliberately NOT filtered by status == in_progress — a session
    # getting marked "completed" (via Finish & compare) should NOT mean
    # scanning that invoice again starts from zero. There is exactly ONE
    # session per invoice, ever; "completed" is just an informational
    # marker, not a hard stop. Resuming scanning flips it back to
    # in_progress so it's clear scanning is active again.
    existing = (
        db.query(ScanSession)
        .filter(ScanSession.invoice_id == invoice_id)
        .order_by(ScanSession.created_at.desc())
        .first()
    )
    if existing:
        if existing.status == ScanSessionStatus.completed:
            existing.status = ScanSessionStatus.in_progress
            existing.completed_at = None
            db.commit()
            db.refresh(existing)
        return session_out(existing, admin)

    session = ScanSession(invoice_id=invoice_id, employee_id=admin.id)
    db.add(session)
    db.commit()
    db.refresh(session)
    return session_out(session, admin)


# NOTE: the paid, Claude-based per-strip endpoint that used to live here
# has been deliberately removed. Strip scanning must never incur a
# per-scan API cost — the mobile app does its own free on-device OCR and
# posts to /scan-strip-manual below instead. If a future need for a paid,
# higher-accuracy fallback ever comes up, that decision should be made
# explicitly, not reintroduced by default.


@router.get("/invoices/{invoice_id}/scan-session", response_model=ScanSessionOut)
def get_invoice_scan_session(
    invoice_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Finds the current (or most recent) scan session for this invoice —
    this is what lets the web admin page show live scanning progress from
    the mobile app, without the admin needing to know a session_id."""
    session = (
        db.query(ScanSession)
        .filter(ScanSession.invoice_id == invoice_id)
        .order_by(ScanSession.created_at.desc())
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="No scanning has started for this invoice yet")
    return session_out(session, admin)


@router.post("/scan-sessions/{session_id}/scan-strip-manual", response_model=StripScanResultOut)
def scan_strip_manual_endpoint(
    session_id: int,
    body: ManualStripScanIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """FREE path — no Claude API call, no cost. The mobile app has already
    run its own on-device OCR (ML Kit) and the employee has reviewed the
    result; this just persists it. This is the endpoint the mobile app
    actually uses for every scan."""
    try:
        record = save_manual_scan(
            db, session_id, admin.id,
            body.medicine_name, body.batch_no, body.mfg_date, body.exp_date,
            attempts_taken=body.attempts_taken,
        )
    except StripScanError as e:
        raise HTTPException(status_code=422, detail=str(e))

    grouped = get_grouped_scan_rows(db, session_id)
    return StripScanResultOut(scan=record, grouped_rows=[GroupedScanRowOut(**row) for row in grouped])


@router.get("/invoices/{invoice_id}/latest-session", response_model=ScanSessionOut)
def get_latest_session_for_invoice(
    invoice_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Finds the most recent scan session (in-progress or completed) for
    this invoice, if any exists — this is what lets the WEB admin page
    show mobile-app scanning progress without an admin needing to open
    the mobile app themselves. Returns 404 if scanning hasn't started yet
    for this invoice from any device."""
    session = (
        db.query(ScanSession)
        .filter(ScanSession.invoice_id == invoice_id)
        .order_by(ScanSession.created_at.desc())
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="No scanning has started for this invoice yet")
    return session_out(session, admin)


@router.get("/scan-sessions/{session_id}", response_model=ScanSessionOut)
def get_scan_session(
    session_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """For reloading the session if the employee's app restarts mid-scan."""
    session = db.get(ScanSession, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Scan session not found")
    return session_out(session, admin)


@router.patch("/scan-sessions/{session_id}/selection", response_model=ScanSessionOut)
def select_line_item(
    session_id: int,
    body: SelectLineItemIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Aims this caller's phone at one invoice line, or clears the aim.

    The web page calls this when a row is clicked; the phone reads the
    result back through any of the session endpoints and restricts
    matching to that row. Passing line_item_id = null returns to free
    scanning across the whole invoice.

    The caller is recorded, and only the caller is shown the selection
    afterwards — see session_out() above for why a shared session makes
    that necessary."""
    session = db.get(ScanSession, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Scan session not found")

    if body.line_item_id is None:
        session.selected_line_item_id = None
        session.selected_by_user_id = None
    else:
        line_item = db.get(InvoiceLineItem, body.line_item_id)
        if not line_item:
            raise HTTPException(status_code=404, detail="Invoice line item not found")
        # Guard against aiming at a line from a different invoice — the
        # phone would then reject every strip in the box with no visible
        # reason why.
        if line_item.invoice_id != session.invoice_id:
            raise HTTPException(
                status_code=422,
                detail="That line item belongs to a different invoice",
            )
        session.selected_line_item_id = line_item.id
        session.selected_by_user_id = admin.id

    db.commit()
    db.refresh(session)
    return session_out(session, admin)


@router.get("/scan-sessions/{session_id}/rows", response_model=list[GroupedScanRowOut])
def get_session_rows(
    session_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """The live grouped table on its own — useful for re-rendering the
    scan screen without re-fetching the whole session."""
    session = db.get(ScanSession, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Scan session not found")
    grouped = get_grouped_scan_rows(db, session_id)
    return [GroupedScanRowOut(**row) for row in grouped]


@router.post("/scan-sessions/{session_id}/complete", response_model=ScanSessionOut)
def complete_scan_session(
    session_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Employee marks scanning done for this invoice. This doesn't run the
    comparison itself — it just closes the session so it stops appearing
    as 'in progress'. Call /compare separately (before or after marking
    complete) to see the match/mismatch report."""
    session = db.get(ScanSession, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Scan session not found")
    session.status = ScanSessionStatus.completed
    session.completed_at = datetime.utcnow()
    # Scanning is over, so the aim is stale — leaving it set would have
    # the next person's phone silently rejecting strips for a row chosen
    # during a session that has already been closed.
    session.selected_line_item_id = None
    session.selected_by_user_id = None
    db.commit()
    db.refresh(session)
    return session_out(session, admin)


@router.get("/scan-sessions/{session_id}/compare", response_model=CompareResultOut)
def compare_scan_session(
    session_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """The 'Compare' button — reconciles everything scanned in this
    session against the invoice's strip-type line items, matched by batch
    number. Can be called any time, even mid-scan, to check progress —
    doesn't require the session to be marked complete first."""
    try:
        result = compare_session(db, session_id)
    except StripScanError as e:
        raise HTTPException(status_code=404, detail=str(e))
    return result


def _guard_merged_scans(db: Session, session_id: int, batch_variants: list[str], new_batch_no: str | None = None, new_qty: int | None = None):
    """Scans already received into stock (merged) must not be removed or
    lowered here — that would leave stock higher than what was counted.
    Corrections after a merge go through Stock Adjustment."""
    sess = db.query(ScanSession).filter(ScanSession.id == session_id).first()
    if not sess:
        return
    wanted = {(v or "").strip().lower() for v in batch_variants}
    if not wanted:
        return
    group = next(
        (row for row in get_grouped_scan_rows(db, session_id)
         if wanted & {(v or "").strip().lower() for v in row["batch_variants"]}),
        None,
    )
    if not group:
        return
    key = (group["batch_no"] or "").strip().lower()
    item = (
        db.query(InvoiceLineItem)
        .filter(InvoiceLineItem.invoice_id == sess.invoice_id, func.lower(InvoiceLineItem.batch_no) == key,
                InvoiceLineItem.merged_qty > 0)
        .first()
    )
    if not item:
        return
    msg = (f'"{item.product_name}" (batch {item.batch_no}) already has {item.merged_qty} received into stock. '
           "Use Stock Adjustment to correct stock instead.")
    if new_batch_no is None and new_qty is None:  # delete
        raise HTTPException(status_code=400, detail=msg)
    if (new_batch_no is not None and new_batch_no.strip().lower() != key) or (new_qty is not None and new_qty < item.merged_qty):
        raise HTTPException(status_code=400, detail=msg)


@router.delete("/scan-sessions/{session_id}/scanned-batch")
def delete_scanned_batch_endpoint(
    session_id: int,
    body: DeleteScannedBatchIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Web-admin 'delete' action on a scanned row — e.g. a garbled OCR
    read that shouldn't count at all. batch_variants comes straight from
    the row's own batch_variants field (see GroupedScanRowOut /
    CompareRowOut), so this targets exactly the underlying scans that
    were merged into that one displayed row, nothing else."""
    _guard_merged_scans(db, session_id, body.batch_variants)
    deleted = delete_scanned_batch(db, session_id, body.batch_variants)
    return {"deleted": deleted}


@router.patch("/scan-sessions/{session_id}/scanned-batch")
def edit_scanned_batch_endpoint(
    session_id: int,
    body: EditScannedBatchIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Web-admin full-row edit — corrects medicine name/batch/EXP and can
    add or remove scan count to match an admin-entered quantity. Works
    both to fix a misread row AND to manually record a count for a line
    item that hasn't been scanned on mobile at all yet (batch_variants
    empty in that case)."""
    if not body.new_batch_no or not body.new_batch_no.strip():
        raise HTTPException(status_code=400, detail="Batch number can't be empty")
    _guard_merged_scans(db, session_id, body.batch_variants, body.new_batch_no, body.new_qty)
    final_count = edit_scanned_batch(
        db, session_id, admin.id,
        body.batch_variants, body.new_medicine_name, body.new_batch_no.strip(), body.new_exp_date, body.new_qty,
    )
    return {"qty": final_count}


class EmailReportIn(BaseModel):
    to_email: str
    sections: list[str] | None = None


@router.get("/scan-sessions/{session_id}/discrepancy-report.pdf")
def download_discrepancy_pdf(
    session_id: int,
    sections: str | None = None,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    try:
        report = filter_sections(build_report(db, session_id), sections.split(",") if sections is not None else None)
    except StripScanError as e:
        raise HTTPException(status_code=404, detail=str(e))
    return Response(
        content=render_pdf(report),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="discrepancy_{report["invoice_no"]}.pdf"'},
    )


@router.post("/scan-sessions/{session_id}/discrepancy-report/email")
def email_discrepancy_report(
    session_id: int,
    payload: EmailReportIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    to = payload.to_email.strip()
    if "@" not in to or " " in to:
        raise HTTPException(status_code=400, detail="Enter a valid email address")
    try:
        report = filter_sections(build_report(db, session_id), payload.sections)
        send_report_email(to, render_pdf(report), report)
    except StripScanError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except EmailNotConfigured as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Could not send email: {e}")
    return {"sent_to": to}


def _get_line_item(db: Session, invoice_id: int, item_id: int) -> InvoiceLineItem:
    item = (
        db.query(InvoiceLineItem)
        .filter(InvoiceLineItem.id == item_id, InvoiceLineItem.invoice_id == invoice_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Invoice row not found")
    return item


@router.post("/invoices/{invoice_id}/line-items", response_model=InvoiceOut)
def add_line_item(
    invoice_id: int,
    body: LineItemCreateIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Adds a row the vendor left off the printed invoice. The row is
    flagged as manually added, with who, when and why. Because scans are
    matched to rows by batch number, any scans already counted for this
    batch stop being 'not on invoice' straight away."""
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    name, batch, reason = body.product_name.strip(), body.batch_no.strip(), body.reason.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Product name can't be empty")
    if not batch:
        raise HTTPException(status_code=400, detail="Batch number can't be empty")
    if not reason:
        raise HTTPException(status_code=400, detail="Please give a reason for adding this row")
    if body.qty < 1:
        raise HTTPException(status_code=400, detail="Qty must be at least 1")
    try:
        pack_type = PackType(body.pack_type)
    except ValueError:
        raise HTTPException(status_code=400, detail="Pack type must be strip, bottle, unit or other")
    for field in ("mrp", "rate", "disc_percent", "taxable_value"):
        value = getattr(body, field)
        if value is not None and value < 0:
            raise HTTPException(status_code=400, detail=f"{field} can't be negative")
    clash = (
        db.query(InvoiceLineItem)
        .filter(InvoiceLineItem.invoice_id == invoice_id, func.lower(InvoiceLineItem.batch_no) == batch.lower())
        .first()
    )
    if clash:
        raise HTTPException(status_code=400, detail=f'Batch {batch} is already on this invoice ("{clash.product_name}")')

    db.add(InvoiceLineItem(
        invoice_id=invoice_id,
        product_name=name,
        batch_no=batch,
        exp_date=(body.exp_date or "").strip() or None,
        mfg_date=(body.mfg_date or "").strip() or None,
        hsn_code=(body.hsn_code or "").strip() or None,
        pack=(body.pack or "").strip(),
        pack_type=pack_type,
        qty=body.qty,
        mrp=body.mrp, rate=body.rate, disc_percent=body.disc_percent, taxable_value=body.taxable_value,
        added_manually=True,
        added_by_id=admin.id,
        added_at=datetime.utcnow(),
        added_reason=reason,
    ))
    db.commit()
    return (
        db.query(Invoice).options(joinedload(Invoice.line_items))
        .filter(Invoice.id == invoice_id).first()
    )


@router.patch("/invoices/{invoice_id}/line-items/{item_id}", response_model=InvoiceOut)
def update_line_item(
    invoice_id: int,
    item_id: int,
    body: LineItemUpdateIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Corrects one invoice row — typically an AI misread of Pack, Batch,
    Exp or Qty. Only the fields sent are changed."""
    item = _get_line_item(db, invoice_id, item_id)
    if (item.merged_qty or 0) > 0:
        if body.batch_no is not None and body.batch_no.strip().lower() != (item.batch_no or "").strip().lower():
            raise HTTPException(status_code=400, detail="This row is already received into stock — its batch number can't be changed.")
        if body.qty is not None and body.qty < item.merged_qty:
            raise HTTPException(status_code=400, detail=f"{item.merged_qty} of this row are already received into stock — qty can't go below that.")
    if body.product_name is not None:
        if not body.product_name.strip():
            raise HTTPException(status_code=400, detail="Product name can't be empty")
        item.product_name = body.product_name.strip()
    if body.batch_no is not None:
        item.batch_no = body.batch_no.strip() or None
    if body.exp_date is not None:
        item.exp_date = body.exp_date.strip() or None
    if body.pack is not None:
        item.pack = body.pack.strip()
    if body.pack_type is not None:
        try:
            item.pack_type = PackType(body.pack_type)
        except ValueError:
            raise HTTPException(status_code=400, detail="Pack type must be strip, bottle, unit or other")
    if body.qty is not None:
        if body.qty < 0:
            raise HTTPException(status_code=400, detail="Qty can't be negative")
        item.qty = body.qty
    if body.mfg_date is not None:
        item.mfg_date = body.mfg_date.strip() or None
    if body.hsn_code is not None:
        item.hsn_code = body.hsn_code.strip() or None
    if body.clear_prices:
        item.mrp = item.rate = item.disc_percent = item.taxable_value = None
    for field in ("mrp", "rate", "disc_percent", "taxable_value"):
        value = getattr(body, field)
        if value is not None:
            if value < 0:
                raise HTTPException(status_code=400, detail=f"{field} can't be negative")
            setattr(item, field, value)
    db.commit()
    invoice = (
        db.query(Invoice).options(joinedload(Invoice.line_items))
        .filter(Invoice.id == invoice_id).first()
    )
    return invoice


@router.delete("/invoices/{invoice_id}/line-items/{item_id}")
def delete_line_item(
    invoice_id: int,
    item_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Removes one invoice row together with everything scanned against
    its batch, in every scan session of this invoice, so nothing is left
    behind as a stray 'not on invoice' row."""
    item = _get_line_item(db, invoice_id, item_id)
    if (item.merged_qty or 0) > 0:
        raise HTTPException(status_code=400, detail="This row is already received into stock, so it can't be deleted. Use Stock Adjustment to correct stock.")
    batch_key = (item.batch_no or "").strip().lower()

    sessions = db.query(ScanSession).filter(ScanSession.invoice_id == invoice_id).all()
    for sess in sessions:
        if sess.selected_line_item_id == item.id:
            sess.selected_line_item_id = None
            sess.selected_by_user_id = None
    db.flush()

    removed_scans = 0
    if batch_key:
        for sess in sessions:
            for row in get_grouped_scan_rows(db, sess.id):
                if (row["batch_no"] or "").strip().lower() == batch_key:
                    removed_scans += delete_scanned_batch(db, sess.id, row["batch_variants"])

    db.delete(item)
    db.commit()
    return {"deleted": True, "scans_removed": removed_scans}


@router.patch("/invoices/{invoice_id}", response_model=InvoiceSummaryOut)
def rename_invoice(
    invoice_id: int,
    body: InvoiceRenameIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Edits the invoice's display name (wholesaler) and/or invoice number."""
    inv = db.query(Invoice).options(joinedload(Invoice.line_items)).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if body.wholesaler_name is not None:
        if not body.wholesaler_name.strip():
            raise HTTPException(status_code=400, detail="Name can't be empty")
        inv.wholesaler_name = body.wholesaler_name.strip()
    if body.invoice_no is not None:
        inv.invoice_no = body.invoice_no.strip() or None
    for field in ("invoice_date", "buyer_name", "buyer_gstin", "buyer_address", "buyer_phone", "place_of_supply"):
        value = getattr(body, field)
        if value is not None:
            setattr(inv, field, value.strip() or None)
    if body.clear_vendor:
        inv.vendor_id = None
    elif body.vendor_id is not None:
        if not db.get(Vendor, body.vendor_id):
            raise HTTPException(status_code=404, detail="Vendor not found")
        inv.vendor_id = body.vendor_id
    if body.clear_amounts:
        inv.taxable_total = inv.gst_percent = inv.gst_amount = inv.total_amount = None
    for field in ("taxable_total", "gst_percent", "gst_amount", "total_amount"):
        value = getattr(body, field)
        if value is not None:
            if value < 0:
                raise HTTPException(status_code=400, detail=f"{field} can't be negative")
            setattr(inv, field, value)
    db.commit()
    db.refresh(inv)
    return _summary(inv)


@router.delete("/invoices/{invoice_id}")
def delete_invoice(
    invoice_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Deletes an invoice with its rows, scan sessions and every scan."""
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if db.query(InvoiceLineItem).filter(InvoiceLineItem.invoice_id == invoice_id, InvoiceLineItem.merged_qty > 0).first():
        raise HTTPException(status_code=400, detail="Part of this invoice is already received into stock (GRN), so it can't be deleted.")
    sessions = db.query(ScanSession).filter(ScanSession.invoice_id == invoice_id).all()
    session_ids = [x.id for x in sessions]
    for sess in sessions:
        sess.selected_line_item_id = None
    db.flush()
    if session_ids:
        db.query(StripScanRecord).filter(StripScanRecord.session_id.in_(session_ids)).delete(synchronize_session=False)
        db.query(ScanSession).filter(ScanSession.id.in_(session_ids)).delete(synchronize_session=False)
    db.query(InvoiceLineItem).filter(InvoiceLineItem.invoice_id == invoice_id).delete(synchronize_session=False)
    db.delete(inv)
    db.commit()
    return {"deleted": True}


@router.get("/invoices/{invoice_id}/export.xlsx")
def export_invoice_excel(
    invoice_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Excel copy of the stock-check table (works before scanning too —
    scan columns are then zero)."""
    inv = db.query(Invoice).options(joinedload(Invoice.line_items)).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    safe = "".join(ch for ch in (inv.invoice_no or str(inv.id)) if ch.isalnum() or ch in "-_") or str(inv.id)
    return Response(
        content=build_invoice_xlsx(db, inv),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="stock_check_{safe}.xlsx"'},
    )

import asyncio
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.core.config import settings
from app.api.routes import auth, b2b, catalog, orders, cnf, admin_extras, uploads, products_import, customer_auth, reviews, relations, prescriptions, wishlist, health_packages, delivery_zones, profile, wallet, returns, stock_verification, admin_users, stock_management, grn, vendor_ledger, stock_transfers, stock_reports, reorder

app = FastAPI(title="Healthycian API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

uploads.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(uploads.UPLOAD_DIR)), name="uploads")

app.include_router(auth.router)
app.include_router(b2b.router)
app.include_router(catalog.router)
app.include_router(orders.router)
app.include_router(cnf.router)
app.include_router(admin_extras.router)
app.include_router(uploads.router)
app.include_router(products_import.router)
app.include_router(customer_auth.router)
app.include_router(reviews.router)
app.include_router(relations.router)
app.include_router(prescriptions.router)
app.include_router(wishlist.router)
app.include_router(health_packages.router)
app.include_router(delivery_zones.router)
app.include_router(profile.router)
app.include_router(wallet.router)
app.include_router(returns.router)
app.include_router(stock_verification.router)
app.include_router(admin_users.router)
app.include_router(stock_management.router)
app.include_router(grn.router)
app.include_router(vendor_ledger.router)
app.include_router(stock_transfers.router)
app.include_router(stock_reports.router)
app.include_router(reorder.router)
app.include_router(reorder.public)


# Once a day, at the hour saved in the reorder settings, email whoever is
# listed there about medicines that need buying. Checked every 15 minutes so
# a restart never skips the day; the date of the last send is stored, so the
# mail goes out once even if the server restarts several times.
@app.on_event("startup")
async def _start_reorder_alerts():
    async def loop():
        from app.core.database import SessionLocal
        from app.services import reorder as reorder_svc

        while True:
            try:
                db = SessionLocal()
                try:
                    if reorder_svc.due_now(db):
                        result = reorder_svc.send_alert(db)
                        logging.info("Reorder alert: %s", result)
                finally:
                    db.close()
            except Exception:
                logging.exception("Reorder alert check failed")
            await asyncio.sleep(900)

    asyncio.create_task(loop())


@app.get("/api/health")
def health():
    return {"status": "ok", "env": settings.ENV}

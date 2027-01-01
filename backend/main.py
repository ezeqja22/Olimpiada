import warnings
warnings.filterwarnings("ignore")

import asyncio
import logging
import os
from datetime import datetime, timedelta

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, Request, HTTPException, Depends # pyright: ignore[reportMissingImports]
from fastapi.middleware.cors import CORSMiddleware # pyright: ignore[reportMissingImports]
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

import models
from account_service import cleanup_unverified_accounts
from admin_dependencies import require_admin
from admin_routes import router as admin_router
from auth.account_security import lift_expired_ban
from auth.routes import router as auth_router
from database import get_db, SessionLocal
from email_service import email_service
from models import User
from settings_service import SETTING_RULES, get_settings_service, list_settings, save_settings

logger = logging.getLogger(__name__)

# Load environment variables
load_dotenv()

app = FastAPI()
# Removed static files mount - will use Cloudinary in production

# Create database tables with error handling

try:
    # All schema changes must be applied explicitly with: alembic upgrade head
    print("Database schema is managed by Alembic")
except Exception as e:
    print(f"Warning: Could not create database tables: {e}")
    print("This is normal if the database is not available yet")

# CORS: allow only explicit frontend origins (no "*" when using credentials)
default_origins = [
    "https://www.olimpiada.al",  # Add your custom domain
    "https://olimpiada.al",      # Add both www and non-www
    "https://science-pioneers.vercel.app",
    "http://localhost:3000",
]
env_origins = os.getenv("FRONTEND_ORIGINS", "").strip()
allowed_origins = [o.strip() for o in env_origins.split(",") if o.strip()] or default_origins

# Health check endpoint (before middleware)
@app.get("/health")
async def health_check():
    """Simple health check endpoint"""
    return {"status": "healthy", "service": "sciencepioneers-backend"}

# Read restrictions in a short-lived session, outside the downstream request.
def disabled_feature(path):
    feature = next((name for name in ("forums", "problems")
                    if path.startswith("/" + name)), None)
    if not feature:
        return None
    with SessionLocal() as db:
        return feature if not get_settings_service(db).is_feature_enabled(feature) else None

@app.middleware("http")
async def settings_middleware(request: Request, call_next):
    try:
        disabled = await run_in_threadpool(disabled_feature, request.url.path)
    except Exception:
        # Preserve the existing fail-open settings behavior, but never replay a request.
        logger.exception("Could not read feature settings")
        disabled = None
    if disabled:
        return JSONResponse(status_code=404, content={"message": f"{disabled.title()} are currently disabled"})
    return await call_next(request)

from library_limits import LibraryUploadLimit
app.add_middleware(LibraryUploadLimit)

# Register CORS after application middleware so even rejected requests
# receive the appropriate CORS headers for allowed frontend origins.
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Requested-With"],
)

app.include_router(auth_router, prefix="/auth", tags=["auth"])
app.include_router(admin_router, tags=["admin"])
from forum_live import router as forum_live_router
app.include_router(forum_live_router)
from phase1_routes import router as phase1_router
app.include_router(phase1_router)
from phase2_routes import router as phase2_router
app.include_router(phase2_router)
from weekly_queue import router as weekly_queue_router
app.include_router(weekly_queue_router)
from weekly_files import router as weekly_files_router
app.include_router(weekly_files_router)
from phase3_routes import router as phase3_router
app.include_router(phase3_router)
from course_files import router as course_files_router
app.include_router(course_files_router)
from family_routes import router as family_router
app.include_router(family_router)
from progress_routes import router as progress_router
app.include_router(progress_router)
from catalog_routes import router as catalog_router
app.include_router(catalog_router)
from learning import router as learning_router
app.include_router(learning_router)
# Removed notification admin router

# Stage 2 help routes map existing migrated tables and never create/alter them.
from help_routes import router as help_router
app.include_router(help_router)

# Public site info endpoint (no auth required)
@app.get("/site-info")
def get_site_info(db: Session = Depends(get_db)):
    """Get public site information (no auth required)"""
    try:
        settings_service = get_settings_service(db)
        site = settings_service.get_site_settings()
        features = settings_service.get_feature_settings()
        analytics_id = settings_service.get_setting("google_analytics_id") or SETTING_RULES["google_analytics_id"][1]
    except Exception:
        # The public pages must still open if the settings cannot be read.
        logger.exception("Could not read site settings")
        site, features, analytics_id = {}, {}, ""
    return {
        "ga4_measurement_id": analytics_id,
        "site_name": site.get("name") or "Olimpiada",
        "site_description": site.get("description") or "A learning community for olympiad students",
        "site_logo": site.get("logo") or "",
        "site_favicon": site.get("favicon") or "",
        "site_theme": site.get("theme") or "light",
        "maintenance_mode": site.get("maintenance_mode", False),
        "maintenance_message": site.get("maintenance_message") or "Site under maintenance",
        "profile_visibility": "public",
        **{f"{feature}_enabled": features.get(f"{feature}_enabled", True) for feature in (
            "forums", "comments", "voting", "bookmarks", "following", "notifications", "reports", "registration")}
    }

def cleanup_expired_users():
    """Remove sign-ups that were never confirmed within a day"""
    with SessionLocal() as db:
        try:
            cleanup_unverified_accounts(db)
        except Exception:
            db.rollback()
            logger.exception("Could not remove unconfirmed sign-ups")

def automatic_cleanup_enabled():
    try:
        with SessionLocal() as db:
            return get_settings_service(db).get_boolean("auto_cleanup_enabled", True)
    except Exception:
        logger.exception("Could not read the cleanup setting")
        return True

def lift_finished_bans():
    """End temporary bans on time, even for members who do not come back to sign in"""
    with SessionLocal() as db:
        for user in db.query(User).filter(User.is_banned.is_(True)).all():
            lift_expired_ban(user, db)

def delete_old_notifications():
    """Delete old notifications only if the administrator chose how long to keep them"""
    with SessionLocal() as db:
        days = get_settings_service(db).get_int("notification_retention_days", 0)
        if days > 0:
            db.query(models.Notification).filter(
                models.Notification.created_at < datetime.utcnow() - timedelta(days=days)
            ).delete(synchronize_session=False)
            db.commit()

# Background task for cleanup
@app.on_event("startup")
async def startup_event():
    """Start background cleanup task"""
    try:
        print("Starting background cleanup task...")
        asyncio.create_task(periodic_cleanup())
        if os.getenv("RAILWAY_DEPLOYMENT_ID") and os.getenv("STAGING_MODE") != "1":
            asyncio.create_task(asyncio.to_thread(email_service.check_brevo))
        print("Background cleanup task started successfully")
        # Single-replica alternative to a paid/extra cron service.
        # Leave disabled when a separate phase2_cron.py worker already runs.
        from inline_scheduler import inline_scheduler_enabled, inline_scheduler_loop
        if inline_scheduler_enabled():
            asyncio.create_task(inline_scheduler_loop())
            print("Optional inline weekly scheduler enabled")
    except Exception as e:
        print(f"ERROR starting background task: {e}")
        import traceback
        traceback.print_exc()

def run_cleanup_cycle():
    """Short housekeeping. One failing step must not stop the others.

    Account anonymization/annual emails remain the responsibility of the explicit
    phase1_cron worker.
    """
    steps = ([cleanup_expired_users] if automatic_cleanup_enabled() else []) + [lift_finished_bans, delete_old_notifications]
    for step in steps:
        try:
            step()
        except Exception:
            logger.exception("Housekeeping step failed")

async def periodic_cleanup():
    """Run cleanup every 5 minutes"""
    while True:
        try:
            await asyncio.sleep(300)  # 5 minutes
            await asyncio.to_thread(run_cleanup_cycle)
        except Exception as e:
            print(f"ERROR in periodic_cleanup: {e}")
            import traceback
            traceback.print_exc()

@app.get("/")
def read_root():
    return {"message": "Olimpiada API"}

@app.get("/test-settings")
def test_settings(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """What the site is really using right now. Never returns passwords or keys."""
    settings_service = get_settings_service(db)
    site = settings_service.get_site_settings()
    features = settings_service.get_feature_settings()
    return {
        "message": "Settings test completed",
        "results": {
            "settings_loaded": True,
            "site_name": site["name"],
            "maintenance_mode": site["maintenance_mode"],
            "forums_enabled": features["forums_enabled"],
            "registration_enabled": features["registration_enabled"],
            "email_configured": email_service.is_configured(),
            "total_settings": len(SETTING_RULES)
        }
    }

@app.get("/get-settings")
def get_all_settings(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """All settings by category, with the value in force"""
    return list_settings(db)

@app.post("/save-settings")
def save_all_settings(data: dict, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Save settings, given directly or under "settings" """
    values = data.get("settings", data)
    if not isinstance(values, dict):
        raise HTTPException(status_code=422, detail="Settings must be an object")
    try:
        saved = save_settings(db, values, admin.id)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error))
    return {
        "message": f"Settings saved successfully! Updated {len(saved)} settings.",
        "updated_count": len(saved)
    }

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)

"""Optional standalone worker for the unverified sign-up cleanup.

The API process already runs the same cleanup, so this is needed only without it.
"""
import logging
import time

from account_service import cleanup_unverified_accounts
from database import SessionLocal

logger = logging.getLogger(__name__)


def start_cleanup_scheduler(interval_seconds=30 * 60):
    while True:
        try:
            with SessionLocal() as db:
                logger.info("Removed %s unconfirmed sign-ups", cleanup_unverified_accounts(db))
        except Exception:
            logger.exception("Cleanup failed; will retry")
        time.sleep(interval_seconds)


if __name__ == "__main__":
    start_cleanup_scheduler()

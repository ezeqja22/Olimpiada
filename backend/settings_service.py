import os
import re
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from models import SystemSettings

# Every setting the site really uses, with its default and allowed range or choices.
# The settings page shows and saves only these. Email delivery is configured with
# environment variables, so no password is ever stored in or read from this table.
MANAGED_SETTINGS = {
    "site": {
        "site_name": ("text", "Olimpiada"),
        "site_description": ("text", "A learning community for olympiad students"),
        "site_logo": ("text", ""),
        "site_favicon": ("text", ""),
        "site_theme": ("choice", "light", ("light", "dark", "auto")),
    },
    "security": {
        "registration_enabled": ("boolean", "true"),
        "password_min_length": ("number", "8", (6, 50)),
        "password_require_special": ("boolean", "false"),
        "session_timeout_hours": ("number", "168", (1, 168)),
        "max_login_attempts": ("number", "5", (3, 20)),
        "lockout_duration_minutes": ("number", "30", (5, 1440)),
    },
    "content": {
        "max_problem_length": ("number", "50000", (100, 50000)),
        "max_comment_length": ("number", "5000", (10, 5000)),
        "max_forum_description_length": ("number", "10000", (50, 10000)),
    },
    "forum": {
        "max_members_per_forum": ("number", "100", (10, 1000)),
        "forum_creation_requires_approval": ("boolean", "false"),
    },
    "notification": {
        "email_notifications_enabled": ("boolean", "true"),
        "in_app_notifications_enabled": ("boolean", "true"),
        # Empty means that notifications are kept.
        "notification_retention_days": ("optional_number", "", (7, 365)),
    },
    "maintenance": {
        "maintenance_mode": ("boolean", "false"),
        "maintenance_message": ("text", "Olimpiada po përditësohet. Provo përsëri pas pak. / "
                                        "We're currently performing maintenance. Please check back later."),
        "auto_cleanup_enabled": ("boolean", "true"),
    },
    "feature": {
        "forums_enabled": ("boolean", "true"),
        "comments_enabled": ("boolean", "true"),
        "voting_enabled": ("boolean", "true"),
        "bookmarks_enabled": ("boolean", "true"),
        "following_enabled": ("boolean", "true"),
        "notifications_enabled": ("boolean", "true"),
        "reports_enabled": ("boolean", "true"),
    },
    "integration": {
        # The server can name the ID, so that only the real site counts visits. A saved one wins.
        "google_analytics_id": ("analytics_id", os.getenv("GA4_MEASUREMENT_ID", "").strip()),
    },
}
SETTING_RULES = {key: rule for group in MANAGED_SETTINGS.values() for key, rule in group.items()}
SECRET_SETTINGS = ("smtp_password",)
MAX_SETTING_LENGTH = 2000


def clean_setting(key: str, value: Any) -> str:
    """Return the value to store, or raise ValueError with a message for the administrator."""
    kind, _, *limits = SETTING_RULES[key]
    text = "" if value is None else str(value).strip()
    if kind == "boolean":
        if text.lower() not in ("true", "false"):
            raise ValueError(f"{key} must be true or false")
        return text.lower()
    if kind == "choice" and text not in limits[0]:
        raise ValueError(f"{key} must be one of: {', '.join(limits[0])}")
    if kind in ("number", "optional_number"):
        if not text and kind == "optional_number":
            return ""
        low, high = limits[0]
        if not (text.isascii() and text.isdigit()) or not low <= int(text) <= high:
            raise ValueError(f"{key} must be a whole number between {low} and {high}")
    if kind == "analytics_id":
        text = text.upper()
        if text and not re.fullmatch(r"G-[A-Z0-9]{4,20}", text):
            raise ValueError("The Google Analytics ID starts with G-, such as G-AB12CD34EF")
    if len(text) > MAX_SETTING_LENGTH:
        raise ValueError(f"{key} is too long")
    return text


def list_settings(db: Session) -> Dict[str, Dict[str, Any]]:
    """All managed settings by category, with the value in force even if it was never saved."""
    stored = {row.key: row for row in db.query(SystemSettings).filter(SystemSettings.key.in_(SETTING_RULES))}

    def entry(key):
        row = stored.get(key)
        return {
            "value": row.value if row and row.value not in (None, "") else SETTING_RULES[key][1],
            "description": row.description if row else None,
            "updated_at": row.updated_at.isoformat() if row and row.updated_at else None,
            "updated_by": row.updater.username if row and row.updater else None,
        }
    return {category: {key: entry(key) for key in group} for category, group in MANAGED_SETTINGS.items()}


def save_settings(db: Session, values: Dict[str, Any], user_id: Optional[int]) -> List[str]:
    """Validate everything first, then store the managed settings. Other keys are ignored.

    Also removes passwords that older versions kept in this table. Raises ValueError.
    """
    clean = {key: clean_setting(key, value) for key, value in values.items() if key in SETTING_RULES}
    stored = {row.key: row for row in db.query(SystemSettings).filter(SystemSettings.key.in_(clean))}
    for key, value in clean.items():
        row = stored.get(key)
        if row is None:
            db.add(SystemSettings(key=key, value=value, updated_by=user_id, updated_at=datetime.utcnow()))
        elif row.value != value:
            row.value = value
            row.updated_by = user_id
            row.updated_at = datetime.utcnow()
    db.query(SystemSettings).filter(SystemSettings.key.in_(SECRET_SETTINGS)).delete(synchronize_session=False)
    db.commit()
    return sorted(clean)


class SettingsService:
    """Service to manage and apply system settings"""
    
    def __init__(self, db: Session):
        self.db = db
        self._cache = {}
        self._load_settings()
    
    def _load_settings(self):
        """Load all settings into cache"""
        settings = self.db.query(SystemSettings).all()
        self._cache = {setting.key: setting.value for setting in settings}
    
    def get_setting(self, key: str, default: Any = None) -> Any:
        """Get a setting value"""
        return self._cache.get(key, default)
    
    def get_boolean(self, key: str, default: bool = False) -> bool:
        """Get a boolean setting"""
        value = self._cache.get(key)
        if value is None or value == "":
            return default
        return value.lower() in ('true', '1', 'yes', 'on')
    
    def get_int(self, key: str, default: int = 0) -> int:
        """Get an integer setting"""
        try:
            return int(self._cache.get(key, str(default)))
        except (ValueError, TypeError):
            return default
    
    def get_site_settings(self) -> Dict[str, Any]:
        """Get site-related settings"""
        return {
            'name': self.get_setting('site_name', 'Olimpiada'),
            'description': self.get_setting('site_description', 'A learning community for olympiad students'),
            'logo': self.get_setting('site_logo', ''),
            'favicon': self.get_setting('site_favicon', ''),
            'theme': self.get_setting('site_theme', 'light'),
            'language': self.get_setting('site_language', 'en'),
            'maintenance_mode': self.get_boolean('maintenance_mode', False),
            'maintenance_message': self.get_setting('maintenance_message', 'Site under maintenance'),
            'profile_visibility': self.get_setting('profile_visibility', 'public')
        }
    
    def get_feature_settings(self) -> Dict[str, bool]:
        """Get feature toggle settings"""
        return {
            'forums_enabled': self.get_boolean('forums_enabled', True),
            'comments_enabled': self.get_boolean('comments_enabled', True),
            'voting_enabled': self.get_boolean('voting_enabled', True),
            'bookmarks_enabled': self.get_boolean('bookmarks_enabled', True),
            'following_enabled': self.get_boolean('following_enabled', True),
            'notifications_enabled': self.get_boolean('notifications_enabled', True),
            'reports_enabled': self.get_boolean('reports_enabled', True),
            'registration_enabled': self.get_boolean('registration_enabled', True)
        }
    
    def get_security_settings(self) -> Dict[str, Any]:
        """Get security-related settings"""
        return {
            'password_min_length': self.get_int('password_min_length', 8),
            'password_require_special': self.get_boolean('password_require_special', False),
            'session_timeout_hours': self.get_int('session_timeout_hours', 168),
            'max_login_attempts': self.get_int('max_login_attempts', 5),
            'lockout_duration_minutes': self.get_int('lockout_duration_minutes', 30)
        }
    
    def get_content_settings(self) -> Dict[str, Any]:
        """Get content-related settings"""
        return {
            'max_problem_length': self.get_int('max_problem_length', 50000),
            'max_comment_length': self.get_int('max_comment_length', 5000),
            'max_forum_description_length': self.get_int('max_forum_description_length', 10000),
            'auto_moderate_content': self.get_boolean('auto_moderate_content', False),
            'require_approval_for_problems': self.get_boolean('require_approval_for_problems', False)
        }
    
    def is_maintenance_mode(self) -> bool:
        """Check if maintenance mode is enabled"""
        return self.get_boolean('maintenance_mode', False)
    
    def is_feature_enabled(self, feature: str) -> bool:
        """Check if a specific feature is enabled"""
        return self.get_boolean(f'{feature}_enabled', True)
    
    def refresh_cache(self):
        """Refresh the settings cache"""
        self._load_settings()

def get_settings_service(db: Session) -> SettingsService:
    """Request-local settings: never retain or share an ORM Session globally."""
    return SettingsService(db)


def refresh_settings_cache(db: Session):
    """Compatibility entry point; each reader now loads committed settings afresh."""
    return get_settings_service(db)

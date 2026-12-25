// Settings the site uses, in the order they are shown: [key, type, Albanian name, English name, limits or choices].
export const settingsGroups = [
  { id: "site", sq: "Faqja", en: "Site", fields: [
    ["site_name", "text", "Emri i faqes", "Site name"],
    ["site_description", "textarea", "Përshkrimi i faqes", "Site description"],
    ["site_logo", "url", "Lidhja e logos", "Logo link"],
    ["site_favicon", "url", "Lidhja e ikonës së faqes", "Favicon link"],
  ] },
  { id: "security", sq: "Siguria", en: "Security", fields: [
    ["registration_enabled", "boolean", "Lejo regjistrime të reja", "Allow new sign-ups"],
    ["password_min_length", "number", "Gjatësia minimale e fjalëkalimit", "Shortest password allowed", [6, 50]],
    ["password_require_special", "boolean", "Kërko shenja të veçanta në fjalëkalim", "Require special characters in passwords"],
    ["session_timeout_hours", "number", "Sa orë mbetet hapur hyrja", "Hours before a member is signed out", [1, 168]],
    ["max_login_attempts", "number", "Numri maksimal i tentativave të hyrjes", "Highest number of login attempts", [3, 20]],
    ["lockout_duration_minutes", "number", "Kohëzgjatja e bllokimit (minuta)", "Lockout length (minutes)", [5, 1440]],
  ] },
  { id: "content", sq: "Përmbajtja", en: "Content", fields: [
    ["max_problem_length", "number", "Gjatësia maksimale e problemës", "Longest problem", [100, 50000]],
    ["max_comment_length", "number", "Gjatësia maksimale e komentit", "Longest comment", [10, 5000]],
    ["max_forum_description_length", "number", "Gjatësia maksimale e përshkrimit të forumit", "Longest forum description", [50, 10000]],
  ] },
  { id: "forum", sq: "Forumet", en: "Forums", fields: [
    ["max_members_per_forum", "number", "Numri maksimal i anëtarëve në forum", "Most members in a forum", [10, 1000]],
    ["forum_creation_requires_approval", "boolean", "Forumet e reja presin miratimin", "New forums wait for approval"],
  ] },
  { id: "notification", sq: "Njoftimet", en: "Notifications", fields: [
    ["email_notifications_enabled", "boolean", "Njoftimet me email", "Email notifications"],
    ["in_app_notifications_enabled", "boolean", "Njoftimet në faqe", "Notifications on the site"],
    ["notification_retention_days", "number", "Sa ditë ruhen njoftimet (bosh: gjithmonë)", "Days to keep notifications (empty: always)", [7, 365]],
  ] },
  { id: "feature", sq: "Çfarë është e hapur", en: "What is open", fields: [
    ["forums_enabled", "boolean", "Forumet", "Forums"],
    ["comments_enabled", "boolean", "Komentet", "Comments"],
    ["voting_enabled", "boolean", "Votimi", "Voting"],
    ["bookmarks_enabled", "boolean", "Problemat e ruajtura", "Saved problems"],
    ["following_enabled", "boolean", "Ndjekja e anëtarëve", "Following members"],
    ["notifications_enabled", "boolean", "Njoftimet", "Notifications"],
    ["reports_enabled", "boolean", "Raportimet", "Reports"],
  ] },
  { id: "maintenance", sq: "Mirëmbajtja", en: "Maintenance", fields: [
    ["maintenance_mode", "boolean", "Mbylle faqen për mirëmbajtje", "Close the site for maintenance"],
    ["maintenance_message", "textarea", "Mesazhi gjatë mirëmbajtjes", "Message during maintenance"],
    ["auto_cleanup_enabled", "boolean", "Pastrimi automatik i të dhënave të vjetra", "Clean up old data automatically"],
  ] },
  { id: "integration", sq: "Shërbime të tjera", en: "Other services", fields: [
    ["google_analytics_id", "text", "Numri i Google Analytics", "Google Analytics ID"],
  ] },
];

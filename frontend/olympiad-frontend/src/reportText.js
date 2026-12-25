const reasons = {
  harassment: ["Ngacmim ose kërcënim", "Harassment or threats"],
  spam: ["Spam", "Spam"],
  inappropriate: ["Përmbajtje fyese", "Offensive content"],
  copyright: ["E drejta e autorit", "Copyright"],
  fake: ["Informacion i rremë", "False information"],
  other: ["Tjetër", "Something else"],
};
/** Why something was reported. Older reports hold free text, which is shown as it is. */
export const reasonLabel = (reason, t) => (reasons[reason] ? t(...reasons[reason]) : reason);

/** The kind of thing that was reported. */
export const reportTypeLabel = (type, t) => ({
  user: t("Anëtar", "Member"), forum: t("Forum", "Forum"), problem: t("Problemë", "Problem"),
  comment: t("Koment", "Comment"), message: t("Mesazh", "Message"),
})[type] || type;

/** One line that says what was reported, such as "Koment nga ben". */
export function reportSubject(report, t) {
  const type = reportTypeLabel(report.report_type, t);
  if (!report.target_username) return t(`${type}, nuk ekziston më`, `${type}, no longer exists`);
  if (report.report_type === "user") return `${type}: ${report.target_username}`;
  return t(`${type} nga ${report.target_username}`, `${type} by ${report.target_username}`);
}

export const reportStatus = (status, t) => ({
  pending: t("Në pritje", "Pending"), under_review: t("Në shqyrtim", "Under review"),
  resolved: t("Zgjidhur", "Resolved"), dismissed: t("Hedhur poshtë", "Dismissed"),
})[status] || status;

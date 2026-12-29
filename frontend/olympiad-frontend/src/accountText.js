const answers = [
  [/^Email already registered$/, "Ky email ka tashmë një llogari."],
  [/^Username already taken$/, "Ky emër përdoruesi është i zënë."],
  [/^Email or username already taken$/, "Emaili ose emri i përdoruesit është i zënë."],
  [/^This username is not allowed/, "Ky emër nuk lejohet. Përdor shkronja, numra, pika ose viza."],
  [/^This email is waiting for verification/, "Ky email pret verifikimin. Shkruaj kodin që të dërguam ose provo përsëri pas 15 minutash."],
  [/^Registration is currently closed$/, "Regjistrimi është i mbyllur për momentin."],
  [/^Password must be at least (\d+) characters long$/, "Fjalëkalimi duhet të ketë të paktën $1 shenja."],
  [/^Password is too long$/, "Fjalëkalimi është shumë i gjatë."],
  [/^Password must contain at least one special character$/, "Fjalëkalimi duhet të ketë të paktën një shenjë të veçantë, p.sh. ! ose ?."],
  [/^Invalid credentials$/, "Emaili ose fjalëkalimi nuk është i saktë."],
  [/^Account locked due to too many failed login attempts\. Try again in (\d+) minutes\.$/, "Pati shumë përpjekje të gabuara. Provo përsëri pas $1 minutash."],
  [/^Account has been deactivated$/, "Kjo llogari është çaktivizuar."],
  [/^Account has been banned.*?Reason: (.*)$/s, "Kjo llogari është përjashtuar. Arsyeja: $1"],
  [/^Site is currently under maintenance/, "Faqja është në mirëmbajtje. Provo përsëri më vonë."],
  [/^Email already verified$/, "Ky email është verifikuar tashmë. Hyr në llogari."],
  [/^Invalid verification code$/, "Kodi nuk është i saktë."],
  [/^Verification code has expired$/, "Kodi ka skaduar. Kërko një kod të ri."],
  [/^Too many attempts/, "Pati shumë përpjekje. Prit 15 minuta, pastaj kërko një kod të ri."],
  [/^The email could not be sent/, "Emaili nuk u dërgua. Provo përsëri më vonë."],
  [/^Invalid or expired token/, "Kjo lidhje nuk vlen më. Kërko një lidhje të re."],
  [/^(Incorrect password|Current password is incorrect|Invalid password|Incorrect old password)/, "Fjalëkalimi aktual nuk është i saktë."],
  [/^You cannot ban or deactivate your own account$/, "Nuk mund të bllokosh ose çaktivizosh llogarinë tënde."],
  [/^You cannot change your own role$/, "Nuk mund të ndryshosh rolin tënd."],
  [/^Cannot modify another admin account$/, "Nuk mund të ndryshosh llogarinë e një administratori tjetër."],
  [/^Report is already assigned$/, "Raportimin e ka marrë dikush tjetër."],
  [/^Enter your parent's email, not your own$/, "Shkruaj emailin e prindit, jo tëndin."],
  [/^This parent is already connected$/, "Ky prind është i lidhur tashmë."],
  [/^This parent declined the invitation$/, "Ky prind e refuzoi ftesën. Mund ta pranojë ende nga emaili që mori."],
  [/^This parent was already invited$/, "Ky prind është ftuar tashmë."],
  [/^You can invite up to 4 parents$/, "Mund të ftosh deri në 4 prindër."],
  [/^This invitation has expired$/, "Ftesa ka skaduar. Kërkoji nxënësit të të ftojë përsëri."],
  [/^Too many requests$/, "Dërgove shumë ftesa sot. Provo përsëri nesër."],
  [/^The Google Analytics ID starts with G-/, "Numri i Google Analytics fillon me G-, p.sh. G-AB12CD34EF."],
  [/^No target users found for this campaign$/, "Asnjë anëtar nuk e merr dot këtë email."],
];

/** Why an account request failed, in the reader's language. The server answers in English, so known answers are translated. */
export function accountError(error, lang, sq, en) {
  if (!error?.response) return lang === "sq" ? "Serveri nuk u arrit. Kontrollo internetin dhe provo përsëri." : "The server could not be reached. Check your connection and try again.";
  const detail = error.response.data?.detail;
  if (typeof detail !== "string") return lang === "sq" ? sq : en;
  if (lang !== "sq") return detail;
  const known = answers.find(([pattern]) => pattern.test(detail));
  return known ? detail.replace(known[0], known[1]) : sq;
}

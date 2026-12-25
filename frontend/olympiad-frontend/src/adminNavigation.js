// Single source of truth for admin navigation and dashboard shortcuts.
import { BookOpen, CalendarDays, ChartColumn, CircleHelp, ClipboardCheck, Flag, FileText, HeartHandshake, History, House, LayoutDashboard, LifeBuoy, Mail, MessagesSquare, Mountain, Presentation, Settings, Trophy, UserCheck, Users } from "lucide-react";

const item = (slug, en, sq, icon, adminOnly = false) => ({
 path: slug ? `/admin/${slug}` : "/admin", en, sq, icon, adminOnly,
});
export const adminGroups = [
 {id:"overview", en:"Overview", sq:"Përmbledhje", items:[
  item("", "Dashboard", "Paneli kryesor", LayoutDashboard),
  item("analytics", "Statistics", "Statistikat", ChartColumn),
 ]},
 {id:"publishing", en:"Competitions & resources", sq:"Garat dhe materialet", items:[
  item("olympiads", "Olympiads", "Olimpiadat", Trophy),
  item("weekly", "Problem of the Week", "Problema e Javës", Mountain),
  item("library", "Online library", "Biblioteka online", BookOpen),
  item("courses", "Materials & tests", "Materiale dhe teste", ClipboardCheck),
  item("content", "Content management", "Menaxhimi i përmbajtjes", FileText),
 ]},
 {id:"community", en:"Community & moderation", sq:"Komuniteti dhe moderimi", items:[
  item("users", "Users", "Përdoruesit", Users),
  item("forums", "Forums", "Forumet", MessagesSquare),
  item("reports", "Reports", "Raportimet", Flag),
  item("user-history", "User history", "Historiku i përdoruesve", History),
 ]},
 {id:"learning", en:"Teachers & families", sq:"Mësuesit dhe familjet", items:[
  item("learning", "Classrooms & calendar", "Grupet dhe kalendari", CalendarDays, true),
  item("teachers", "Teacher applications", "Aplikimet e mësuesve", UserCheck),
  item("tutoring", "1-to-1 requests", "Kërkesat individuale", Presentation),
  item("parents", "Parent reports", "Raportet për prindërit", HeartHandshake),
 ]},
 {id:"website", en:"Website & communication", sq:"Faqja dhe komunikimi", items:[
  item("site-content", "Website content", "Përmbajtja e faqes", House, true),
  item("faq", "FAQ", "Pyetje të shpeshta", CircleHelp),
  item("support", "Support", "Mbështetja", LifeBuoy),
  item("email", "Email", "Email", Mail, true),
  item("settings", "Settings", "Cilësimet", Settings, true),
 ]},
];
export const adminLabel = (entry, lang) => entry[lang === "en" ? "en" : "sq"];
export const adminRoleLabel = (role, lang) => ({
 admin: {en:"Administrator",sq:"Administrator"},
 super_admin: {en:"Super administrator",sq:"Superadministrator"},
 moderator: {en:"Moderator",sq:"Moderator"},
 reviewer: {en:"Reviewer",sq:"Vlerësues"},
 user: {en:"User",sq:"Përdorues"},
 student: {en:"Student",sq:"Nxënës"},
 teacher: {en:"Teacher",sq:"Mësues"},
 parent: {en:"Parent",sq:"Prind"},
}[role]?.[lang === "en" ? "en" : "sq"] || String(role || "").replaceAll("_"," "));
export const adminPathActive = (path, pathname) =>
 path === "/admin" ? pathname.replace(/\/$/, "") === path : pathname === path || pathname.startsWith(path + "/");
const normalize = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
export function visibleAdminGroups(role, query = "") {
 const search = normalize(query);
 const isAdmin = ["admin","super_admin"].includes(role);
 return adminGroups.map(group => ({
  ...group,
  items: group.items.filter(entry =>
   (!entry.adminOnly || isAdmin) && (!search || normalize([group.en,group.sq,entry.en,entry.sq,entry.path].join(" ")).includes(search))
  ),
 })).filter(group => group.items.length);
}

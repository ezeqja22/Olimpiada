/* eslint-disable no-unused-vars */
import React, { useEffect, lazy } from "react";
import { AuthProvider } from "./context/AuthContext";
import {LanguageProvider} from "./context/LanguageContext";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import "./journey.css";
import "./routePages.css";
// Removed WebSocket import
import Header from "./components/Header";
import SiteFooter from "./components/SiteFooter";
import {useAuth} from "./context/AuthContext";
import {useLocation} from "react-router-dom";
import Homepage from "./Homepage";
import ProtectedRoute, { OpenRoute } from "./ProtectedRoute";
import AnalyticsConsent from "./AnalyticsConsent";
import ToastProvider from "./components/ToastProvider";
import ConfirmProvider from "./components/ConfirmProvider";
import PlatformSurface from "./components/PlatformSurface";

import RouteLoadBoundary from "./components/RouteLoadBoundary";
import { SITE, isListed, pageHead } from "./seo.mjs";
import { useLanguage } from "./context/LanguageContext";
const PublicForums = lazy(() => import("./PublicForums"));
const Signup = lazy(() => import("./Signup"));
const Login = lazy(() => import("./Login"));
const Feed = lazy(() => import("./Feed"));
const CreateProblem = lazy(() => import("./CreateProblem"));
const Explore = lazy(() => import("./AccessPages").then(m => ({default:m.Explore})));
const Learning = lazy(() => import("./AccessPages").then(m => ({default:m.Learning})));
const Tutoring = lazy(() => import("./AccessPages").then(m => ({default:m.Tutoring})));
const AdminTutoring = lazy(() => import("./AdminPhase1").then(m => ({default:m.AdminTutoring})));
const Olympiads = lazy(() => import("./Olympiads"));
const Library = lazy(() => import("./Library"));
const AdminOlympiads = lazy(() => import("./AdminCatalogues").then(m => ({default:m.AdminOlympiads})));
const AdminLibrary = lazy(() => import("./AdminCatalogues").then(m => ({default:m.AdminLibrary})));
const AdminContent = lazy(() => import("./AdminContent"));
const WeeklyPage = lazy(() => import("./WeeklyPage"));
const AdminWeekly = lazy(() => import("./WeeklyPage").then(m => ({default:m.AdminWeekly})));
const CourseHub = lazy(() => import("./CourseHub"));
const LearningIntro = lazy(() => import("./LearningIntro"));
const AcademicLearning = lazy(() => import("./LearningHub"));
const AdminCourses = lazy(() => import("./AdminCourses"));
const TeacherApplicationPage = lazy(() => import("./ExperiencePages").then(m => ({default:m.TeacherApplicationPage})));
const TeacherWorkspace = lazy(() => import("./ExperiencePages").then(m => ({default:m.TeacherWorkspace})));
const AdminTeachers = lazy(() => import("./AdminExperience").then(m => ({default:m.AdminTeachers})));
const AdminParents = lazy(() => import("./AdminExperience").then(m => ({default:m.AdminParents})));
const AdminSiteEditor = lazy(() => import("./AdminSiteEditor"));
const NotFound = lazy(() => import("./NotFound"));
const FamilyPage = lazy(() => import("./FamilyPage"));
const ProgressPage = lazy(() => import("./ProgressPage"));
const ParentInvitation = lazy(() => import("./ParentInvitation"));
const ProblemDetail = lazy(() => import("./ProblemDetail"));
const UserProfile = lazy(() => import("./UserProfile"));
const PublicUserProfile = lazy(() => import("./PublicUserProfile"));
const EmailVerification = lazy(() => import("./EmailVerification"));
const SearchResults = lazy(() => import("./SearchResults"));
const Forums = lazy(() => import("./Forums"));
const ForumDetail = lazy(() => import("./ForumDetail"));
const ThreadPage = lazy(() => import("./ThreadPage"));
const SubjectPage = lazy(() => import("./SubjectPage"));
const Notifications = lazy(() => import("./Notifications"));
const Settings = lazy(() => import("./Settings"));
const ResetPassword = lazy(() => import("./ResetPassword"));
const FollowersFollowing = lazy(() => import("./components/FollowersFollowing"));
const AdminLayout = lazy(() => import("./AdminLayout"));
const AdminDashboard = lazy(() => import("./AdminDashboard"));
const AdminUsers = lazy(() => import("./AdminUsers"));
const AdminForums = lazy(() => import("./AdminForums"));
const AdminReports = lazy(() => import("./AdminReports"));
const AdminUserHistory = lazy(() => import("./AdminUserHistory"));
const AdminSettings = lazy(() => import("./AdminSettings"));
const AdminEmail = lazy(() => import("./AdminEmail"));
const AdminAnalytics = lazy(() => import("./AdminAnalytics"));
const ForgotPassword = lazy(() => import("./ForgotPassword"));
const FAQPage = lazy(() => import("./HelpPages").then(m => ({default:m.FAQPage})));
const SupportPage = lazy(() => import("./HelpPages").then(m => ({default:m.SupportPage})));
const AdminFAQ = lazy(() => import("./AdminHelp").then(m => ({default:m.AdminFAQ})));
const AdminSupport = lazy(() => import("./AdminHelp").then(m => ({default:m.AdminSupport})));

function ForumsEntry(){const {currentUser,authLoading}=useAuth();return authLoading?null:currentUser?<Forums/>:<PublicForums/>;}
/** Visitors read how Learning works. A link to one of its tabs still asks them to log in first. */
function LearningEntry(){const {currentUser,authLoading}=useAuth(),{search}=useLocation();return !currentUser&&!authLoading&&!search?<LearningIntro/>:<ProtectedRoute><AcademicLearning/></ProtectedRoute>;}
function ConnectedPage({children}){return <div className="connected-page"><Header/>{children}<SiteFooter/></div>;}
/** Pages for members, forms and missing pages stay out of Google; the others name their one address. */
function setSearchTags(pathname){
 document.head.querySelectorAll('meta[name="robots"],link[rel="canonical"]').forEach(tag=>tag.remove());
 const listed=isListed(pathname),tag=document.createElement(listed?'link':'meta');
 if(listed){tag.rel='canonical';tag.href=SITE+(pathname.replace(/\/+$/,'')||'/homepage');}
 else{tag.name='robots';tag.content='noindex';}
 document.head.append(tag);
}
function RouteOrientation(){
 const {pathname}=useLocation(),{lang}=useLanguage();
 useEffect(()=>setSearchTags(pathname),[pathname]);
 useEffect(()=>{
  let focused=false,frame;
  const orient=()=>{
   const main=document.querySelector('main');
   if(main){main.id='main-content';main.tabIndex=-1;if(!focused){main.focus({preventScroll:true});focused=true}}
   const heading=document.querySelector('h1'),title=heading?.textContent;
   document.title=heading?.dataset.pageTitle||pageHead(pathname,lang)?.title||(title?title+' · Olimpiada':'Olimpiada');
  };
  const observer=new MutationObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(orient)});
  observer.observe(document.body,{childList:true,subtree:true,characterData:true});orient();
  return()=>{observer.disconnect();cancelAnimationFrame(frame)};
 },[pathname,lang]);
 return null;
}
function App() {
  // Removed WebSocket functionality

  return (
    <Router>
      <LanguageProvider>
      <AuthProvider>
        <AnalyticsConsent /><RouteOrientation/>
        <ToastProvider>
          <ConfirmProvider>
            <PlatformSurface><RouteLoadBoundary><Routes>
              <Route path="/" element={<Navigate to="/homepage" replace />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/homepage" element={<Homepage />} />
              <Route path="/pricing" element={<Navigate to="/explore" replace />} />
              <Route path="/explore" element={<ConnectedPage><Explore /></ConnectedPage>} />
              <Route path="/library/:id?" element={<ConnectedPage><Library /></ConnectedPage>} />
              <Route path="/olympiads/:slug?" element={<ConnectedPage><Olympiads /></ConnectedPage>} />
              <Route path="/learning" element={<LearningEntry />} />
              <Route path="/calendar" element={<Navigate to="/learning?tab=calendar" replace />} />
              <Route path="/courses" element={<Navigate to="/learning?tab=materials" replace />} />
              <Route path="/weekly" element={<ConnectedPage><WeeklyPage /></ConnectedPage>} />
              <Route path="/forum-catalog" element={<Navigate to="/forums" replace />} />
              <Route path="/teacher/apply" element={<ConnectedPage><TeacherApplicationPage /></ConnectedPage>} />
              <Route path="/teacher/workspace" element={<Navigate to="/learning?tab=assessment" replace />} />
              <Route path="/faq" element={<FAQPage />} />
              <Route path="/support" element={<SupportPage />} />
              <Route path="/family" element={<ProtectedRoute><ConnectedPage><FamilyPage /></ConnectedPage></ProtectedRoute>} />
              <Route path="/progress/:studentId?" element={<ProtectedRoute><ConnectedPage><ProgressPage /></ConnectedPage></ProtectedRoute>} />
              <Route path="/parent-invitation" element={<ParentInvitation />} />
              <Route path="/teacher/courses" element={<Navigate to="/learning?tab=publish" replace />} />
              <Route path="/tutoring" element={<Navigate to="/learning?tab=tutoring" replace />} />
              <Route
                path="/feed"
                element={
                  <OpenRoute><Feed /></OpenRoute>
                }
              />
              <Route
                path="/create-problem"
                element={
                  <ProtectedRoute>
                    <CreateProblem />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/problem/:id"
                element={
                  <ProtectedRoute><ProblemDetail /></ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <UserProfile />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile/:username"
                element={
                  <ProtectedRoute>
                    <PublicUserProfile />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/user/:username"
                element={
                  <ProtectedRoute>
                    <PublicUserProfile />
                  </ProtectedRoute>
                }
              />
              <Route path="/verify-email" element={<EmailVerification />} />
              <Route
                path="/search"
                element={
                  <ProtectedRoute>
                    <SearchResults />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/forums"
                element={
                  <ForumsEntry />
                }
              />
              <Route
                path="/forum/:forumId"
                element={
                  <ProtectedRoute>
                    <ForumDetail />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/forum/:forumId/info"
                element={
                  <ProtectedRoute>
                    <ForumDetail />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/forum/:forumId/thread/:messageId"
                element={
                  <ProtectedRoute>
                    <ThreadPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/subject/:subject"
                element={
                  <OpenRoute><SubjectPage /></OpenRoute>
                }
              />
              <Route path="/notifications" element={<ProtectedRoute><ConnectedPage><Notifications /></ConnectedPage></ProtectedRoute>} />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <Settings />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/followers/:userId"
                element={
                  <ProtectedRoute>
                    <FollowersFollowing type="followers" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/following/:userId"
                element={
                  <ProtectedRoute>
                    <FollowersFollowing type="following" />
                  </ProtectedRoute>
                }
              />

              {/* Admin Routes */}
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminDashboard />} />
                <Route path="users" element={<AdminUsers />} />
                <Route path="forums" element={<AdminForums />} />
                <Route path="reports" element={<AdminReports />} />
                <Route path="user-history" element={<AdminUserHistory />} />
                <Route path="settings" element={<AdminSettings />} />
                <Route path="email" element={<AdminEmail />} />
                <Route path="analytics" element={<AdminAnalytics />} />
                <Route path="tutoring" element={<AdminTutoring />} />
                <Route path="content" element={<AdminContent />} />
                <Route path="weekly" element={<AdminWeekly />} />
                <Route path="courses" element={<AdminCourses />} />
                <Route path="learning" element={<AcademicLearning adminMode />} />
                <Route path="library" element={<AdminLibrary />} />
                <Route path="olympiads" element={<AdminOlympiads />} />
                <Route path="teachers" element={<AdminTeachers />} />
                <Route path="site-content" element={<AdminSiteEditor />} />
                <Route path="branding" element={<Navigate to="/admin/site-content" replace />} />
                <Route path="faq" element={<AdminFAQ />} />
                <Route path="support" element={<AdminSupport />} />
                <Route path="parents" element={<AdminParents />} />
              </Route>
            <Route path="/learning-resources" element={<Navigate to="/learning?tab=materials" replace />}/><Route path="*" element={<NotFound />}/>
            </Routes></RouteLoadBoundary></PlatformSurface>
          </ConfirmProvider>
        </ToastProvider>
      </AuthProvider>
      </LanguageProvider>
    </Router>
  );
}

export default App;


import { Suspense, lazy, useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import RequireAuth from "@/components/auth/RequireAuth";
import { Layout } from "@/components/layout/Layout";
import { RouteFallback } from "@/components/layout/RouteFallback";
import Login from "@/pages/auth/Login";
import PublicLanding from "@/pages/public/PublicLanding";
import { useAppStore } from "@/lib/store";

const ForgotPassword = lazy(() => import("@/pages/auth/ForgotPassword"));
const OAuthCallback = lazy(() => import("@/pages/auth/OAuthCallback"));
const ResetPassword = lazy(() => import("@/pages/auth/ResetPassword"));
const VerifyEmail = lazy(() => import("@/pages/auth/VerifyEmail"));
const LegalPage = lazy(() => import("@/pages/public/LegalPage"));
const AdminDashboard = lazy(() => import("@/pages/admin/AdminDashboard"));
const EmployerCandidates = lazy(() => import("@/pages/employer/EmployerCandidates"));
const EmployerDashboard = lazy(() => import("@/pages/employer/EmployerDashboard"));
const EmployerOnboarding = lazy(() => import("@/pages/employer/EmployerOnboarding"));
const EmployerVacancies = lazy(() => import("@/pages/employer/EmployerVacancies"));
const EmployerVacancyEditor = lazy(() => import("@/pages/employer/EmployerVacancyEditor"));
const Community = lazy(() => import("@/pages/Community"));
const Messages = lazy(() => import("@/pages/Messages"));
const Profile = lazy(() => import("@/pages/Profile"));
const Settings = lazy(() => import("@/pages/Settings"));
const StudentApplications = lazy(() => import("@/pages/student/StudentApplications"));
const StudentDashboard = lazy(() => import("@/pages/student/StudentDashboard"));
const StudentOnboarding = lazy(() => import("@/pages/student/StudentOnboarding"));
const StudentVacancies = lazy(() => import("@/pages/student/StudentVacancies"));
const StudentVacancyDetail = lazy(() => import("@/pages/student/StudentVacancyDetail"));

function useThemeClass() {
  const theme = useAppStore((s) => s.theme);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
    root.style.colorScheme = theme;
  }, [theme]);
}

export default function App() {
  useThemeClass();
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<PublicLanding />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password/:token" element={<ResetPassword />} />
        <Route
          path="/verify-email"
          element={
            <RequireAuth>
              <VerifyEmail />
            </RequireAuth>
          }
        />
        <Route path="/oauth/callback/:provider" element={<OAuthCallback />} />
        <Route path="/legal/:slug" element={<LegalPage />} />

        <Route
          path="/student/onboarding"
          element={
            <RequireAuth allow={["student"]}>
              <StudentOnboarding />
            </RequireAuth>
          }
        />
        <Route
          path="/employer/onboarding"
          element={
            <RequireAuth allow={["employer"]}>
              <EmployerOnboarding />
            </RequireAuth>
          }
        />

        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        <Route
          element={
            <RequireAuth allow={["student"]}>
              <Layout />
            </RequireAuth>
          }
        >
          <Route path="/student" element={<StudentDashboard />} />
          <Route path="/student/vacancies" element={<StudentVacancies />} />
          <Route path="/student/vacancies/:id" element={<StudentVacancyDetail />} />
          <Route path="/student/applications" element={<StudentApplications />} />
          <Route path="/student/messages" element={<Messages />} />
          <Route path="/student/community" element={<Community />} />
          <Route path="/student/*" element={<StudentDashboard />} />
        </Route>

        <Route
          element={
            <RequireAuth allow={["employer"]}>
              <Layout />
            </RequireAuth>
          }
        >
          <Route path="/employer" element={<EmployerDashboard />} />
          <Route path="/employer/vacancies" element={<EmployerVacancies />} />
          <Route path="/employer/vacancies/new" element={<EmployerVacancyEditor />} />
          <Route path="/employer/vacancies/:id/edit" element={<EmployerVacancyEditor />} />
          <Route path="/employer/candidates" element={<EmployerCandidates />} />
          <Route path="/employer/messages" element={<Messages />} />
          <Route path="/employer/community" element={<Community />} />
          <Route path="/employer/*" element={<EmployerDashboard />} />
        </Route>

        <Route
          element={
            <RequireAuth allow={["admin", "moderator", "superadmin"]}>
              <Layout />
            </RequireAuth>
          }
        >
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/*" element={<AdminDashboard />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

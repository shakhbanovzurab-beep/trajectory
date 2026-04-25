import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import RequireAuth from "@/components/auth/RequireAuth";
import { Layout } from "@/components/layout/Layout";
import ForgotPassword from "@/pages/auth/ForgotPassword";
import Login from "@/pages/auth/Login";
import OAuthCallback from "@/pages/auth/OAuthCallback";
import ResetPassword from "@/pages/auth/ResetPassword";
import VerifyEmail from "@/pages/auth/VerifyEmail";
import LegalPage from "@/pages/public/LegalPage";
import AdminDashboard from "@/pages/admin/AdminDashboard";
import EmployerCandidates from "@/pages/employer/EmployerCandidates";
import EmployerDashboard from "@/pages/employer/EmployerDashboard";
import EmployerOnboarding from "@/pages/employer/EmployerOnboarding";
import EmployerVacancies from "@/pages/employer/EmployerVacancies";
import EmployerVacancyEditor from "@/pages/employer/EmployerVacancyEditor";
import Profile from "@/pages/Profile";
import PublicLanding from "@/pages/public/PublicLanding";
import Settings from "@/pages/Settings";
import StudentApplications from "@/pages/student/StudentApplications";
import StudentDashboard from "@/pages/student/StudentDashboard";
import StudentOnboarding from "@/pages/student/StudentOnboarding";
import StudentVacancies from "@/pages/student/StudentVacancies";
import StudentVacancyDetail from "@/pages/student/StudentVacancyDetail";
import { useAppStore } from "@/lib/store";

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
  );
}

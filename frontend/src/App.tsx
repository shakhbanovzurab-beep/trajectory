import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import Layout from '@/src/components/layout/Layout'
import AdminLayout from '@/src/components/admin/AdminLayout'
import EmployerLayout from '@/src/components/employer/EmployerLayout'
import { useAppStore } from '@/src/lib/store'
import { useEffect } from 'react'
import { api } from '@/src/lib/api'
import { Skeleton } from '@/src/components/ui/skeleton'
import { initTracker, trackPageView } from '@/src/lib/tracker'
import { preloadChatData } from '@/src/lib/chatCache'
import { useReducedMotion } from '@/src/lib/useReducedMotion'
import { isProUser } from '@/src/components/ProGate.utils'
import HasbullahEasterEgg from '@/src/components/HasbullahEasterEgg'

// Lazy-loaded pages — each becomes its own chunk
const Dashboard = lazy(() => import('@/src/pages/Dashboard'))
const Vacancies = lazy(() => import('@/src/pages/Vacancies'))
const Recommendations = lazy(() => import('@/src/pages/Recommendations'))
const Analytics = lazy(() => import('@/src/pages/Analytics'))
const Profile = lazy(() => import('@/src/pages/Profile'))
const Settings = lazy(() => import('@/src/pages/Settings'))
const Login = lazy(() => import('@/src/pages/Login'))
const Chat = lazy(() => import('@/src/pages/Chat'))

// Лендинг отдаётся nginx как статический /landing/index.html на корне сайта.
// Если SPA внутренней навигацией попадает на «/» (Link to="/", logo-клик и т.п.),
// делаем полный перезагруз — чтобы nginx показал статический лендинг.
function StaticLandingRedirect() {
  useEffect(() => { window.location.replace('/') }, [])
  return null
}
const Onboarding = lazy(() => import('@/src/pages/Onboarding'))
const SavedSearches = lazy(() => import('@/src/pages/SavedSearches'))
const Invitations = lazy(() => import('@/src/pages/Invitations'))
const AdminDashboard = lazy(() => import('@/src/pages/admin/AdminDashboard'))
const AdminUsers = lazy(() => import('@/src/pages/admin/AdminUsers'))
const AdminUserDetail = lazy(() => import('@/src/pages/admin/AdminUserDetail'))
const AdminVacancies = lazy(() => import('@/src/pages/admin/AdminVacancies'))
const AdminParser = lazy(() => import('@/src/pages/admin/AdminParser'))
const AdminSettings = lazy(() => import('@/src/pages/admin/AdminSettings'))
const AdminLiveKit = lazy(() => import('@/src/pages/admin/AdminLiveKit'))
const AdminAnalytics = lazy(() => import('@/src/pages/admin/AdminAnalytics'))
const AdminChannels = lazy(() => import('@/src/pages/admin/AdminChannels'))
const AdminReviews = lazy(() => import('@/src/pages/admin/AdminReviews'))
const AdminMetrics = lazy(() => import('@/src/pages/admin/AdminMetrics'))
const AdminAiAnalyst = lazy(() => import('@/src/pages/admin/AdminAiAnalyst'))
const AdminHypotheses = lazy(() => import('@/src/pages/admin/AdminHypotheses'))
const AdminEmail = lazy(() => import('@/src/pages/admin/AdminEmail'))
const AdminSideJobs = lazy(() => import('@/src/pages/admin/AdminSideJobs'))
const AdminSideJobDetail = lazy(() => import('@/src/pages/admin/AdminSideJobDetail'))
const AdminAuditLog = lazy(() => import('@/src/pages/admin/AdminAuditLog'))
const EmployerDashboard = lazy(() => import('@/src/pages/employer/EmployerDashboard'))
const EmployerVacancies = lazy(() => import('@/src/pages/employer/EmployerVacancies'))
const ConstructionVacancyForm = lazy(() => import('@/src/pages/employer/ConstructionVacancyForm'))
const EmployerSideJobs = lazy(() => import('@/src/pages/employer/EmployerSideJobs'))
const EmployerSideJobForm = lazy(() => import('@/src/pages/employer/EmployerSideJobForm'))
const EmployerSideJobEdit = lazy(() => import('@/src/pages/employer/EmployerSideJobEdit'))
const SideJobDetail = lazy(() => import('@/src/pages/side-jobs/SideJobDetail'))
const StudentSideJobs = lazy(() => import('@/src/pages/side-jobs/StudentSideJobs'))
const StudentInternshipsHub = lazy(() => import('@/src/pages/internships/StudentInternshipsHub'))
const InternshipCompanyDetail = lazy(() => import('@/src/pages/internships/InternshipCompanyDetail'))
const InternshipStudentDetail = lazy(() => import('@/src/pages/internships/InternshipStudentDetail'))
const EmployerInternshipsHub = lazy(() => import('@/src/pages/internships/EmployerInternshipsHub'))
const EducationTrajectoryPage = lazy(() => import('@/src/pages/internships/EducationTrajectoryPage'))
const MyTrajectory = lazy(() => import('@/src/pages/MyTrajectory'))
const AdminInternshipPeriods = lazy(() => import('@/src/pages/admin/AdminInternshipPeriods'))
const EmployerVacancyForm = lazy(() => import('@/src/pages/employer/EmployerVacancyForm'))
const EmployerCandidates = lazy(() => import('@/src/pages/employer/EmployerCandidates'))
const EmployerCandidatePortfolio = lazy(() => import('@/src/pages/employer/EmployerCandidatePortfolio'))
const EmployerRecommendations = lazy(() => import('@/src/pages/employer/EmployerRecommendations'))
const EmployerInvitations = lazy(() => import('@/src/pages/employer/EmployerInvitations'))
const EmployerCompanyProfile = lazy(() => import('@/src/pages/employer/EmployerCompanyProfile'))
const EmployerCalendar = lazy(() => import('@/src/pages/employer/EmployerCalendar'))
const EmployerAIChat = lazy(() => import('@/src/pages/employer/EmployerAIChat'))
const EmployerFiles = lazy(() => import('@/src/pages/employer/EmployerFiles'))
const EmployerTeam = lazy(() => import('@/src/pages/employer/EmployerTeam'))
const EmployerProfile = lazy(() => import('@/src/pages/employer/EmployerProfile'))
const EmployerSettings = lazy(() => import('@/src/pages/Settings'))
const EmployerIntegrations = lazy(() => import('@/src/pages/employer/EmployerIntegrations'))
const VacancyPublic = lazy(() => import('@/src/pages/VacancyPublic'))
const MeetingRoom = lazy(() => import('@/src/pages/MeetingRoom'))

function PageLoader() {
  return (
    <div className="p-6 space-y-4">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-[300px]" />
    </div>
  )
}

const readAuthToken = () => localStorage.getItem('auth_token')

function RequireOnboarding({ children }: { children: React.ReactNode }) {
  const { user } = useAppStore()
  if (user && !user.onboarding) {
    return <Navigate to="/onboarding" replace />
  }
  return <>{children}</>
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user } = useAppStore()
  if (!user) {
    return readAuthToken() ? null : <Navigate to="/login" replace />
  }
  if (!user.is_admin) {
    return <Navigate to="/dashboard" replace />
  }
  return <>{children}</>
}

function RequireEmployer({ children }: { children: React.ReactNode }) {
  const { user } = useAppStore()
  if (!user) {
    return readAuthToken() ? null : <Navigate to="/login" replace />
  }
  if (!user.is_employer) {
    return <Navigate to="/dashboard" replace />
  }
  return <>{children}</>
}

function RouteTracker() {
  const location = useLocation()
  useEffect(() => { trackPageView(location.pathname) }, [location])
  return null
}

const Favorites = lazy(() => import('@/src/pages/Favorites'))
const Channels = lazy(() => import('@/src/pages/Channels'))
const DirectMessages = lazy(() => import('@/src/pages/DirectMessages'))
const OAuthCallback = lazy(() => import('@/src/pages/OAuthCallback'))
const StudentPortfolio = lazy(() => import('@/src/pages/student/StudentPortfolio'))
const Employers = lazy(() => import('@/src/pages/Employers'))
const ResetPassword = lazy(() => import('@/src/pages/ResetPassword'))
const Upgrade = lazy(() => import('@/src/pages/Upgrade'))
const PaymentResult = lazy(() => import('@/src/pages/PaymentResult'))
const LegalPage = lazy(() => import('@/src/pages/LegalPage'))
const NotFound = lazy(() => import('@/src/pages/NotFound'))

export default function App() {
  const { theme, token, user, setAuth, logout, setFavoriteIds } = useAppStore()
  const setTheme = useAppStore(s => s.setTheme)
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const root = window.document.documentElement
    root.classList.remove('light', 'dark')
    root.classList.add(theme)
    root.setAttribute('data-theme', theme)
    root.style.colorScheme = theme
    root.classList.toggle('motion-reduce', reducedMotion)
  }, [theme, reducedMotion])

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'trajectoria-theme' || !e.newValue) return
      if (e.newValue === 'light' || e.newValue === 'dark') setTheme(e.newValue)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [setTheme])

  useEffect(() => { initTracker() }, [])

  useEffect(() => {
    const savedToken = readAuthToken()
    if (savedToken && !user) {
      api.getMe().then(u => {
        setAuth(savedToken, u)
        api.getFavoriteIds().then(setFavoriteIds).catch(() => {})
        if (isProUser(u)) preloadChatData()
      }).catch(() => {
        logout()
      })
    } else if (token) {
      api.getFavoriteIds().then(setFavoriteIds).catch(() => {})
      if (isProUser(user)) preloadChatData()
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional effect (data load / livekit / auth / media / mount-only)
  }, [])

  const defaultRedirect = token && user?.is_admin
    ? '/admin'
    : token && user?.is_employer
      ? (user.onboarding ? '/employer' : '/onboarding')
      : token && user && !user.onboarding
        ? '/onboarding'
        : '/dashboard'

  return (
    <BrowserRouter>
      <RouteTracker />
      <HasbullahEasterEgg />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={token ? <Navigate to={defaultRedirect} replace /> : <StaticLandingRedirect />} />
          <Route path="/login" element={token ? <Navigate to={defaultRedirect} replace /> : <Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/legal/privacy" element={<LegalPage slug="privacy" />} />
          <Route path="/legal/terms" element={<LegalPage slug="terms" />} />
          <Route path="/legal/consent" element={<LegalPage slug="consent" />} />
          <Route path="/legal/consent-marketing" element={<LegalPage slug="consent-marketing" />} />
          <Route path="/legal/cookies" element={<LegalPage slug="cookies" />} />
          <Route path="/legal/recommendations" element={<LegalPage slug="recommendations" />} />
          <Route path="/auth/hh/callback" element={<OAuthCallback provider="hh" />} />
          <Route path="/auth/telegram/callback" element={<OAuthCallback provider="telegram" />} />
          <Route path="/employers" element={<Employers />} />
          <Route path="/vacancy/:id" element={<VacancyPublic />} />
          <Route path="/onboarding" element={token ? <Onboarding /> : <Navigate to="/login" replace />} />

          {/* Admin routes */}
          <Route element={token ? <RequireAdmin><AdminLayout /></RequireAdmin> : <Navigate to="/login" replace />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/users" element={<AdminUsers />} />
            <Route path="/admin/users/:id" element={<AdminUserDetail />} />
            <Route path="/admin/users/:studentId/portfolio" element={<EmployerCandidatePortfolio />} />
            <Route path="/admin/vacancies" element={<AdminVacancies />} />
            <Route path="/admin/parser" element={<AdminParser />} />
            <Route path="/admin/livekit" element={<AdminLiveKit />} />
            <Route path="/admin/settings" element={<AdminSettings />} />
            <Route path="/admin/analytics" element={<AdminAnalytics />} />
            <Route path="/admin/channels" element={<AdminChannels />} />
            <Route path="/admin/reviews" element={<AdminReviews />} />
            <Route path="/admin/metrics" element={<AdminMetrics />} />
            <Route path="/admin/ai-analyst" element={<AdminAiAnalyst />} />
            <Route path="/admin/hypotheses" element={<AdminHypotheses />} />
            <Route path="/admin/email" element={<AdminEmail />} />
            <Route path="/admin/side-jobs" element={<AdminSideJobs />} />
            <Route path="/admin/side-jobs/audit" element={<AdminAuditLog />} />
            <Route path="/admin/side-jobs/:id" element={<AdminSideJobDetail />} />
            <Route path="/admin/internships" element={<AdminInternshipPeriods />} />
          </Route>

          {/* Employer routes */}
          <Route element={token ? <RequireEmployer><EmployerLayout /></RequireEmployer> : <Navigate to="/login" replace />}>
            <Route path="/employer" element={<EmployerDashboard />} />
            <Route path="/employer/vacancies" element={<EmployerVacancies />} />
            <Route path="/employer/vacancies/new" element={<EmployerVacancyForm />} />
            <Route path="/employer/construction-vacancies/new" element={<ConstructionVacancyForm />} />
            <Route path="/employer/vacancies/:id/edit" element={<EmployerVacancyForm />} />
            <Route path="/employer/candidates" element={<EmployerCandidates />} />
            <Route path="/employer/candidates/:studentId/portfolio" element={<EmployerCandidatePortfolio />} />
            <Route path="/employer/recommendations" element={<EmployerRecommendations />} />
            <Route path="/employer/invitations" element={<EmployerInvitations />} />
            <Route path="/employer/company" element={<EmployerCompanyProfile />} />
            <Route path="/employer/calendar" element={<EmployerCalendar />} />
            <Route path="/employer/settings/integrations" element={<EmployerIntegrations />} />
            <Route path="/employer/ai-chat" element={<EmployerAIChat />} />
            <Route path="/employer/files" element={<EmployerFiles />} />
            <Route path="/employer/team" element={<EmployerTeam />} />
            <Route path="/employer/profile" element={<EmployerProfile />} />
            <Route path="/employer/settings" element={<EmployerSettings />} />
            <Route path="/employer/internships" element={<EmployerInternshipsHub />} />
            <Route path="/employer/internships/students/:id" element={<InternshipStudentDetail />} />
            <Route path="/employer/side-jobs" element={<EmployerSideJobs />} />
            <Route path="/employer/side-jobs/new" element={<EmployerSideJobForm />} />
            <Route path="/employer/side-jobs/:id/edit" element={<EmployerSideJobEdit />} />
            <Route path="/employer/side-jobs/:id" element={<SideJobDetail />} />
          </Route>

          {/* Meeting room — anyone (including guests without account) */}
          <Route path="/meeting/:roomId" element={<Suspense fallback={<PageLoader />}><MeetingRoom /></Suspense>} />

          {/* Regular user routes */}
          <Route element={token ? <RequireOnboarding><Layout /></RequireOnboarding> : <Navigate to="/login" replace />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/vacancies" element={<Vacancies />} />
            <Route path="/recommendations" element={<Recommendations />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/skill-gap" element={<Navigate to="/analytics" replace />} />
            <Route path="/skill-mindmap" element={<Navigate to="/analytics" replace />} />
            <Route path="/saved-searches" element={<SavedSearches />} />
            <Route path="/favorites" element={<Favorites />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/invitations" element={<Invitations />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/channels" element={<Channels />} />
            <Route path="/channels/:slug" element={<Channels />} />
            <Route path="/messages" element={<DirectMessages />} />
            <Route path="/messages/:userId" element={<DirectMessages />} />
            <Route path="/upgrade" element={<Upgrade />} />
            <Route path="/payment/result" element={<PaymentResult />} />
            <Route path="/portfolio" element={<StudentPortfolio />} />
            <Route path="/side-jobs" element={<StudentSideJobs />} />
            <Route path="/side-jobs/:id" element={<SideJobDetail />} />
            <Route path="/internships" element={<StudentInternshipsHub />} />
            <Route path="/internships/companies/:id" element={<InternshipCompanyDetail />} />
            <Route path="/internships/trajectory" element={<EducationTrajectoryPage />} />
            <Route path="/trajectory" element={<MyTrajectory />} />
          </Route>

          {/* 404 — catch-all */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

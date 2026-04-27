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
import { isProUser } from '@/src/components/ProGate'

// Lazy-loaded pages — each becomes its own chunk
const Dashboard = lazy(() => import('@/src/pages/Dashboard'))
const Vacancies = lazy(() => import('@/src/pages/Vacancies'))
const Recommendations = lazy(() => import('@/src/pages/Recommendations'))
const Analytics = lazy(() => import('@/src/pages/Analytics'))
const Profile = lazy(() => import('@/src/pages/Profile'))
const Settings = lazy(() => import('@/src/pages/Settings'))
const Login = lazy(() => import('@/src/pages/Login'))
const Chat = lazy(() => import('@/src/pages/Chat'))
const Landing = lazy(() => import('@/src/pages/Landing'))
const Onboarding = lazy(() => import('@/src/pages/Onboarding'))
const SavedSearches = lazy(() => import('@/src/pages/SavedSearches'))
const Invitations = lazy(() => import('@/src/pages/Invitations'))
const AdminDashboard = lazy(() => import('@/src/pages/admin/AdminDashboard'))
const AdminUsers = lazy(() => import('@/src/pages/admin/AdminUsers'))
const AdminUserDetail = lazy(() => import('@/src/pages/admin/AdminUserDetail'))
const AdminVacancies = lazy(() => import('@/src/pages/admin/AdminVacancies'))
const AdminParser = lazy(() => import('@/src/pages/admin/AdminParser'))
const AdminSettings = lazy(() => import('@/src/pages/admin/AdminSettings'))
const AdminAnalytics = lazy(() => import('@/src/pages/admin/AdminAnalytics'))
const AdminChannels = lazy(() => import('@/src/pages/admin/AdminChannels'))
const AdminReviews = lazy(() => import('@/src/pages/admin/AdminReviews'))
const AdminMetrics = lazy(() => import('@/src/pages/admin/AdminMetrics'))
const AdminAiAnalyst = lazy(() => import('@/src/pages/admin/AdminAiAnalyst'))
const AdminHypotheses = lazy(() => import('@/src/pages/admin/AdminHypotheses'))
const AdminEmail = lazy(() => import('@/src/pages/admin/AdminEmail'))
const EmployerDashboard = lazy(() => import('@/src/pages/employer/EmployerDashboard'))
const EmployerVacancies = lazy(() => import('@/src/pages/employer/EmployerVacancies'))
const EmployerVacancyForm = lazy(() => import('@/src/pages/employer/EmployerVacancyForm'))
const EmployerCandidates = lazy(() => import('@/src/pages/employer/EmployerCandidates'))
const EmployerRecommendations = lazy(() => import('@/src/pages/employer/EmployerRecommendations'))
const EmployerInvitations = lazy(() => import('@/src/pages/employer/EmployerInvitations'))
const EmployerCompanyProfile = lazy(() => import('@/src/pages/employer/EmployerCompanyProfile'))
const EmployerCalendar = lazy(() => import('@/src/pages/employer/EmployerCalendar'))
const EmployerAIChat = lazy(() => import('@/src/pages/employer/EmployerAIChat'))
const EmployerFiles = lazy(() => import('@/src/pages/employer/EmployerFiles'))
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
    return localStorage.getItem('auth_token') ? null : <Navigate to="/login" replace />
  }
  if (!user.is_admin) {
    return <Navigate to="/dashboard" replace />
  }
  return <>{children}</>
}

function RequireEmployer({ children }: { children: React.ReactNode }) {
  const { user } = useAppStore()
  if (!user) {
    return localStorage.getItem('auth_token') ? null : <Navigate to="/login" replace />
  }
  if (!user.is_employer) {
    return <Navigate to="/dashboard" replace />
  }
  return <>{children}</>
}

function RouteTracker() {
  const location = useLocation()
  useEffect(() => { trackPageView(location.pathname) }, [location.pathname])
  return null
}

const Favorites = lazy(() => import('@/src/pages/Favorites'))
const Channels = lazy(() => import('@/src/pages/Channels'))
const DirectMessages = lazy(() => import('@/src/pages/DirectMessages'))
const OAuthCallback = lazy(() => import('@/src/pages/OAuthCallback'))
const InterviewTrainer = lazy(() => import('@/src/pages/InterviewTrainer'))
const InterviewSession = lazy(() => import('@/src/pages/InterviewSession'))
const DirectionPage = lazy(() => import('@/src/pages/seo/DirectionPage'))
const SalaryPage = lazy(() => import('@/src/pages/seo/SalaryPage'))
const Employers = lazy(() => import('@/src/pages/Employers'))
const ResetPassword = lazy(() => import('@/src/pages/ResetPassword'))
const Upgrade = lazy(() => import('@/src/pages/Upgrade'))
const PaymentResult = lazy(() => import('@/src/pages/PaymentResult'))
const LegalPage = lazy(() => import('@/src/pages/LegalPage'))

// Shop pages
const ShopLayout = lazy(() => import('@/src/components/shop/ShopLayout'))
const ShopPublicShell = lazy(() => import('@/src/components/shop/ShopPublicShell'))
const ShopHome = lazy(() => import('@/src/pages/shop/ShopHome'))
const ShopCategory = lazy(() => import('@/src/pages/shop/ShopCategory'))
const ShopProduct = lazy(() => import('@/src/pages/shop/ShopProduct'))
const ShopCart = lazy(() => import('@/src/pages/shop/ShopCart'))
const ShopCheckout = lazy(() => import('@/src/pages/shop/ShopCheckout'))
const ShopOrders = lazy(() => import('@/src/pages/shop/ShopOrders'))
const ShopOrderDetail = lazy(() => import('@/src/pages/shop/ShopOrderDetail'))
const ShopWishlist = lazy(() => import('@/src/pages/shop/ShopWishlist'))
const ShopSearch = lazy(() => import('@/src/pages/shop/ShopSearch'))
const ShopPaymentResult = lazy(() => import('@/src/pages/shop/ShopPaymentResult'))

// Learn (LMS) pages
const LearnCatalog = lazy(() => import('@/src/pages/learn/Catalog'))
const LearnCourse = lazy(() => import('@/src/pages/learn/Course'))
const LearnDashboard = lazy(() => import('@/src/pages/learn/LearnDashboard'))
const LearnTools = lazy(() => import('@/src/pages/learn/Tools'))
const LearnAuthor = lazy(() => import('@/src/pages/learn/author/CourseBuilder'))
const MentorReviewQueue = lazy(() => import('@/src/pages/learn/mentor/ReviewQueue'))
const MentorReviewDetail = lazy(() => import('@/src/pages/learn/mentor/ReviewDetail'))
const PeerReviewQueue = lazy(() => import('@/src/pages/learn/PeerReviewQueue'))
const PeerReviewDetail = lazy(() => import('@/src/pages/learn/PeerReviewDetail'))
const AdminCourses = lazy(() => import('@/src/pages/admin/AdminCourses'))
const CourseAnalytics = lazy(() => import('@/src/pages/admin/CourseAnalytics'))

// Admin shop pages
const AdminShopDashboard = lazy(() => import('@/src/pages/admin/AdminShopDashboard'))
const AdminShopProducts = lazy(() => import('@/src/pages/admin/AdminShopProducts'))
const AdminShopProductForm = lazy(() => import('@/src/pages/admin/AdminShopProductForm'))
const AdminShopCategories = lazy(() => import('@/src/pages/admin/AdminShopCategories'))
const AdminShopOrders = lazy(() => import('@/src/pages/admin/AdminShopOrders'))
const AdminShopPromos = lazy(() => import('@/src/pages/admin/AdminShopPromos'))
const AdminShopReviews = lazy(() => import('@/src/pages/admin/AdminShopReviews'))
const AdminShopParser = lazy(() => import('@/src/pages/admin/AdminShopParser'))

export default function App() {
  const { theme, token, user, setAuth, logout, setFavoriteIds } = useAppStore()
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const root = window.document.documentElement
    root.classList.remove('light', 'dark')
    root.classList.add(theme)
    root.style.colorScheme = theme
    root.classList.toggle('motion-reduce', reducedMotion)
  }, [theme, reducedMotion])

  useEffect(() => { initTracker() }, [])

  useEffect(() => {
    const savedToken = localStorage.getItem('auth_token')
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
  }, [])

  const defaultRedirect = token && user?.is_admin
    ? '/admin'
    : token && user?.is_employer
      ? '/employer'
      : token && user && !user.onboarding
        ? '/onboarding'
        : '/dashboard'

  return (
    <BrowserRouter>
      <RouteTracker />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={token ? <Navigate to={defaultRedirect} replace /> : <Landing />} />
          <Route path="/login" element={token ? <Navigate to={defaultRedirect} replace /> : <Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/legal/privacy" element={<LegalPage slug="privacy" />} />
          <Route path="/legal/terms" element={<LegalPage slug="terms" />} />
          <Route path="/legal/consent" element={<LegalPage slug="consent" />} />
          <Route path="/legal/consent-marketing" element={<LegalPage slug="consent-marketing" />} />
          <Route path="/legal/cookies" element={<LegalPage slug="cookies" />} />
          <Route path="/auth/hh/callback" element={<OAuthCallback provider="hh" />} />
          <Route path="/auth/telegram/callback" element={<OAuthCallback provider="telegram" />} />
          <Route path="/direction/:slug" element={<DirectionPage />} />
          <Route path="/salary/:direction/:city" element={<SalaryPage />} />
          <Route path="/employers" element={<Employers />} />
          <Route path="/vacancy/:id" element={<VacancyPublic />} />
          <Route path="/onboarding" element={token ? <Onboarding /> : <Navigate to="/login" replace />} />

          {/* Admin routes */}
          <Route element={token ? <RequireAdmin><AdminLayout /></RequireAdmin> : <Navigate to="/login" replace />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/users" element={<AdminUsers />} />
            <Route path="/admin/users/:id" element={<AdminUserDetail />} />
            <Route path="/admin/vacancies" element={<AdminVacancies />} />
            <Route path="/admin/parser" element={<AdminParser />} />
            <Route path="/admin/settings" element={<AdminSettings />} />
            <Route path="/admin/analytics" element={<AdminAnalytics />} />
            <Route path="/admin/channels" element={<AdminChannels />} />
            <Route path="/admin/reviews" element={<AdminReviews />} />
            <Route path="/admin/metrics" element={<AdminMetrics />} />
            <Route path="/admin/ai-analyst" element={<AdminAiAnalyst />} />
            <Route path="/admin/hypotheses" element={<AdminHypotheses />} />
            <Route path="/admin/email" element={<AdminEmail />} />
            <Route path="/admin/courses" element={<AdminCourses />} />
            <Route path="/admin/courses/:slug/analytics" element={<CourseAnalytics />} />
            <Route path="/admin/shop" element={<AdminShopDashboard />} />
            <Route path="/admin/shop/products" element={<AdminShopProducts />} />
            <Route path="/admin/shop/products/new" element={<AdminShopProductForm />} />
            <Route path="/admin/shop/products/:id/edit" element={<AdminShopProductForm />} />
            <Route path="/admin/shop/categories" element={<AdminShopCategories />} />
            <Route path="/admin/shop/orders" element={<AdminShopOrders />} />
            <Route path="/admin/shop/promos" element={<AdminShopPromos />} />
            <Route path="/admin/shop/reviews" element={<AdminShopReviews />} />
            <Route path="/admin/shop/parser" element={<AdminShopParser />} />
          </Route>

          {/* Employer routes */}
          <Route element={token ? <RequireEmployer><EmployerLayout /></RequireEmployer> : <Navigate to="/login" replace />}>
            <Route path="/employer" element={<EmployerDashboard />} />
            <Route path="/employer/vacancies" element={<EmployerVacancies />} />
            <Route path="/employer/vacancies/new" element={<EmployerVacancyForm />} />
            <Route path="/employer/vacancies/:id/edit" element={<EmployerVacancyForm />} />
            <Route path="/employer/candidates" element={<EmployerCandidates />} />
            <Route path="/employer/recommendations" element={<EmployerRecommendations />} />
            <Route path="/employer/invitations" element={<EmployerInvitations />} />
            <Route path="/employer/company" element={<EmployerCompanyProfile />} />
            <Route path="/employer/calendar" element={<EmployerCalendar />} />
            <Route path="/employer/settings/integrations" element={<EmployerIntegrations />} />
            <Route path="/employer/ai-chat" element={<EmployerAIChat />} />
            <Route path="/employer/files" element={<EmployerFiles />} />
            <Route path="/employer/profile" element={<EmployerProfile />} />
            <Route path="/employer/settings" element={<EmployerSettings />} />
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
            <Route path="/interview" element={<InterviewTrainer />} />
            <Route path="/interview/:sessionId" element={<InterviewSession />} />
            <Route path="/learn" element={<LearnCatalog />} />
            <Route path="/learn/tools" element={<LearnTools />} />
            <Route path="/learn/my" element={<LearnDashboard />} />
            <Route path="/learn/author" element={<LearnAuthor />} />
            <Route path="/learn/author/:slug" element={<LearnAuthor />} />
            <Route path="/learn/mentor" element={<MentorReviewQueue />} />
            <Route path="/learn/mentor/submissions/:id" element={<MentorReviewDetail />} />
            <Route path="/learn/peer" element={<PeerReviewQueue />} />
            <Route path="/learn/peer/:id" element={<PeerReviewDetail />} />
            <Route path="/learn/:slug" element={<LearnCourse />} />
            <Route path="/shop" element={<ShopLayout />}>
              <Route path="cart" element={<ShopCart />} />
              <Route path="checkout" element={<ShopCheckout />} />
              <Route path="orders" element={<ShopOrders />} />
              <Route path="orders/:id" element={<ShopOrderDetail />} />
              <Route path="wishlist" element={<ShopWishlist />} />
              <Route path="payment/result" element={<ShopPaymentResult />} />
            </Route>
          </Route>

          {/* Public shop catalog (open to guests for SEO and Pro funnel) */}
          <Route element={token ? <RequireOnboarding><Layout /></RequireOnboarding> : <ShopPublicShell />}>
            <Route path="/shop" element={<ShopLayout />}>
              <Route index element={<ShopHome />} />
              <Route path="category/:slug" element={<ShopCategory />} />
              <Route path="product/:slug" element={<ShopProduct />} />
              <Route path="search" element={<ShopSearch />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

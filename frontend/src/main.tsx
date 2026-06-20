import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App.tsx'
import { BrandToaster } from './components/BrandToaster'
import './index.css'
import './lib/i18n'
import { initSentry } from './lib/sentry'
import { installAuthFetch } from './lib/authFetch'

initSentry()

installAuthFetch(() => {
  if (window.location.pathname !== '/login') {
    window.location.href = '/login'
  }
})

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: 1,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <BrandToaster />
    </QueryClientProvider>
  </StrictMode>,
)

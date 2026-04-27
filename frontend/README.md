# HH DS Market Analytics Dashboard

A modern, production-ready dashboard for Data Science job market analytics in Russia (2026).

## Tech Stack
- **Vite 6 + React 19 + TypeScript 5**
- **React Router DOM v7**
- **Tailwind CSS v4**
- **shadcn/ui** (Radix UI primitives)
- **Recharts 3** (Beta)
- **TanStack Query v5**
- **TanStack Table v8**
- **Zustand** (State management)
- **Lucide React** (Icons)

## Features
- **Dashboard**: KPI metrics, direction distribution, skill-salary correlation, and weekly trends.
- **Vacancies**: Advanced data table with search, pagination, and export capabilities.
- **Recommendations**: AI-powered resume matching (simulated) with match scores and explanations.
- **Analytics**: Deep dive into salary correlations and regional trends.
- **Dark Mode**: Fully supported and default.

## How to connect real backend
1. Replace `src/lib/api.ts` mock implementations with real `fetch` or `axios` calls.
2. Update the `Vacancy` and `DashboardStats` interfaces to match your backend response.
3. For the recommendations feature, update `api.getRecommendations` to send a `FormData` object with the file to your FastAPI/Node.js endpoint.

## Setup
```bash
npm install
npm run dev
```

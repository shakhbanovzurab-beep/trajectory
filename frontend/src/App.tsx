import { Navigate, Route, Routes } from "react-router-dom";

import PublicLanding from "@/pages/public/PublicLanding";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<PublicLanding />} />
      <Route path="/student/*" element={<Placeholder role="Студент" />} />
      <Route path="/employer/*" element={<Placeholder role="Работодатель" />} />
      <Route path="/admin/*" element={<Placeholder role="Администратор" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function Placeholder({ role }: { role: string }) {
  return (
    <main className="min-h-screen flex items-center justify-center bg-neutral-50">
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-semibold">Платформа «{role}»</h1>
        <p className="text-neutral-500">Скелет. Фаза 1+ ещё впереди.</p>
      </div>
    </main>
  );
}

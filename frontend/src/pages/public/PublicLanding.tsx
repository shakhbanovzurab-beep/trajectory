import { Link } from "react-router-dom";

export default function PublicLanding() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-white to-neutral-50">
      <section className="mx-auto max-w-5xl px-6 py-24 text-center space-y-6">
        <h1 className="text-5xl font-semibold tracking-tight">Траектория</h1>
        <p className="text-xl text-neutral-600 max-w-2xl mx-auto">
          Персонализированный подбор практик, стажировок и подработки для
          студентов — в экосистеме университета и индустриальных партнёров.
        </p>
        <div className="flex items-center justify-center gap-3 pt-4">
          <Link
            to="/student"
            className="rounded-md bg-black px-5 py-2.5 text-white hover:bg-neutral-800"
          >
            Для студентов
          </Link>
          <Link
            to="/employer"
            className="rounded-md border border-neutral-300 px-5 py-2.5 hover:bg-white"
          >
            Для работодателей
          </Link>
        </div>
      </section>
    </main>
  );
}

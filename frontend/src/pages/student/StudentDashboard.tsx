import { useTranslation } from "react-i18next";

import { FilesPanel } from "@/components/files/FilesPanel";
import { RecommendationsPanel } from "@/components/student/RecommendationsPanel";
import { useAppStore } from "@/lib/store";

export default function StudentDashboard() {
  const user = useAppStore((s) => s.user);
  const { t } = useTranslation();
  return (
    <section className="mx-auto max-w-6xl space-y-6 px-6 py-10">
      <header>
        <h1 className="text-2xl font-semibold">
          {t("dashboard.welcomeStudent", { name: user?.full_name || "" })}
        </h1>
        {user?.username && (
          <p className="mt-1 text-sm text-muted-foreground">@{user.username}</p>
        )}
      </header>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <RecommendationsPanel />
        </div>
        <div className="space-y-6">
          <FilesPanel />
        </div>
      </div>
    </section>
  );
}

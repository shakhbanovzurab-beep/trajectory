import { useTranslation } from "react-i18next";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FilesPanel } from "@/components/files/FilesPanel";
import { useAppStore } from "@/lib/store";

export default function StudentDashboard() {
  const user = useAppStore((s) => s.user);
  const { t } = useTranslation();
  return (
    <section className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <header>
        <h1 className="text-2xl font-semibold">
          {t("dashboard.welcomeStudent", { name: user?.full_name || "" })}
        </h1>
        {user?.username && (
          <p className="mt-1 text-sm text-muted-foreground">@{user.username}</p>
        )}
        <p className="mt-2 text-muted-foreground">{t("dashboard.comingRecommendations")}</p>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("nav.vacancies")}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">—</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("nav.applications")}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">—</CardContent>
        </Card>
      </div>
      <FilesPanel />
    </section>
  );
}

import { useTranslation } from "react-i18next";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FilesPanel } from "@/components/files/FilesPanel";

export default function EmployerDashboard() {
  const { t } = useTranslation();
  return (
    <section className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <header>
        <h1 className="text-2xl font-semibold">{t("dashboard.welcomeEmployer")}</h1>
        <p className="mt-2 text-muted-foreground">{t("dashboard.comingEmployer")}</p>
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
            <CardTitle>{t("nav.candidates")}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">—</CardContent>
        </Card>
      </div>
      <FilesPanel />
    </section>
  );
}

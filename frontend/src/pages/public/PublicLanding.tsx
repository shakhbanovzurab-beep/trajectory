import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { PublicHeader } from "@/components/layout/PublicHeader";
import { Button } from "@/components/ui/button";

export default function PublicLanding() {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicHeader />
      <main className="mx-auto max-w-5xl px-6 py-20 text-center">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{t("landing.title")}</h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          {t("landing.subtitle")}
        </p>
        <div className="mt-8 flex items-center justify-center gap-3">
          <Button asChild size="lg">
            <Link to="/register">{t("landing.ctaPrimary")}</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/login">{t("landing.ctaSecondary")}</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}

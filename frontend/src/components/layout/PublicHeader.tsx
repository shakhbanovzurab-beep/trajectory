import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { LanguageToggle } from "@/components/layout/LanguageToggle";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import Logo from "@/components/layout/Logo";

export function PublicHeader() {
  const { t } = useTranslation();
  return (
    <header className="flex items-center justify-between px-6 py-5">
      <Link to="/">
        <Logo size="lg" />
      </Link>
      <nav className="flex items-center gap-2">
        <ThemeToggle />
        <LanguageToggle />
        <Button variant="ghost" asChild>
          <Link to="/login">{t("common.login")}</Link>
        </Button>
        <Button asChild>
          <Link to="/register">{t("common.register")}</Link>
        </Button>
      </nav>
    </header>
  );
}

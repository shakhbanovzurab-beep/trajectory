import { Button } from "@/components/ui/button";
import { useAppStore } from "@/lib/store";

export function LanguageToggle() {
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const next = language === "ru" ? "en" : "ru";
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-9 w-9"
      onClick={() => setLanguage(next)}
      title={language === "ru" ? "Switch to English" : "Переключить на русский"}
    >
      <span className="text-xs font-bold uppercase">{next}</span>
    </Button>
  );
}

import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAppStore } from "@/lib/store";

export function AuthTopControls() {
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);

  return (
    <div className="fixed right-4 top-4 z-50 flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon"
        className="h-9 w-9"
        onClick={() => setLanguage(language === "ru" ? "en" : "ru")}
        title={language === "ru" ? "Switch to English" : "Переключить на русский"}
      >
        <span className="text-xs font-bold uppercase">{language === "ru" ? "EN" : "RU"}</span>
      </Button>
      <Button variant="ghost" size="icon" className="h-9 w-9" onClick={toggleTheme}>
        {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </Button>
    </div>
  );
}

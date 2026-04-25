import { FormEvent, useReducer } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Briefcase, GraduationCap, Lock, Mail, Moon, Sun, User } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/store";
import type { TokenResponse, UserPublic } from "@/types/api";

type Role = "student" | "employer";

interface State {
  isRegister: boolean;
  loading: boolean;
  email: string;
  password: string;
  name: string;
  role: Role;
  acceptLegal: boolean;
  acceptMarketing: boolean;
  error: string | null;
}

type Action =
  | { type: "set"; field: keyof Omit<State, "isRegister" | "loading" | "error"> }
  | { type: "value"; field: keyof State; value: unknown };

const INITIAL: State = {
  isRegister: false,
  loading: false,
  email: "",
  password: "",
  name: "",
  role: "student",
  acceptLegal: false,
  acceptMarketing: false,
  error: null,
};

function reducer(state: State, action: { field: keyof State; value: unknown }): State {
  return { ...state, [action.field]: action.value };
}

function destinationFor(role: UserPublic["role"]): string {
  if (role === "employer") return "/employer";
  if (role === "admin" || role === "moderator" || role === "superadmin") return "/admin";
  return "/student";
}

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  const { t } = useTranslation();
  const setTokens = useAppStore((s) => s.setTokens);
  const setUser = useAppStore((s) => s.setUser);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);

  const [state, dispatch] = useReducer(reducer, {
    ...INITIAL,
    isRegister: params.get("register") === "true" || location.pathname === "/register",
  });
  const set = <K extends keyof State>(field: K, value: State[K]) =>
    dispatch({ field, value });

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    set("error", null);
    if (state.isRegister && !state.acceptLegal) {
      set("error", t("auth.legalMustAccept"));
      return;
    }
    set("loading", true);
    try {
      const tokens = state.isRegister
        ? await api.post<TokenResponse>(
            "/api/auth/register",
            {
              email: state.email,
              password: state.password,
              full_name: state.name,
              role: state.role,
            },
            false,
          )
        : await api.post<TokenResponse>(
            "/api/auth/login",
            { email: state.email, password: state.password },
            false,
          );
      setTokens(tokens);
      if (state.isRegister) {
        navigate(state.role === "student" ? "/student/onboarding" : "/employer/onboarding", {
          replace: true,
        });
        return;
      }
      const user = await api.get<UserPublic>("/api/auth/me");
      setUser(user);
      navigate(destinationFor(user.role), { replace: true });
    } catch (err) {
      set("error", err instanceof ApiError ? err.detail : t("common.error"));
    } finally {
      set("loading", false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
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

      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary text-primary-foreground">
            <svg viewBox="0 0 16 16" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M2 13 L8 3 L14 13" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx="8" cy="3" r="1.5" fill="currentColor" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold">{t("brand.name")}</h1>
        </div>

        {state.isRegister && (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => set("role", "student")}
              className={cn(
                "flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all",
                state.role === "student"
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-card hover:bg-accent",
              )}
            >
              <GraduationCap
                className={cn(
                  "h-6 w-6",
                  state.role === "student" ? "text-primary" : "text-muted-foreground",
                )}
              />
              <span
                className={cn(
                  "text-sm font-semibold",
                  state.role === "student" ? "text-primary" : "text-foreground",
                )}
              >
                {t("auth.roleStudent")}
              </span>
              <span className="text-xs text-muted-foreground">{t("auth.roleStudentHint")}</span>
            </button>
            <button
              type="button"
              onClick={() => set("role", "employer")}
              className={cn(
                "flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all",
                state.role === "employer"
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-card hover:bg-accent",
              )}
            >
              <Briefcase
                className={cn(
                  "h-6 w-6",
                  state.role === "employer" ? "text-primary" : "text-muted-foreground",
                )}
              />
              <span
                className={cn(
                  "text-sm font-semibold",
                  state.role === "employer" ? "text-primary" : "text-foreground",
                )}
              >
                {t("auth.roleEmployer")}
              </span>
              <span className="text-xs text-muted-foreground">{t("auth.roleEmployerHint")}</span>
            </button>
          </div>
        )}

        <Card>
          <CardContent className="pt-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              {state.isRegister && (
                <div className="relative">
                  <User className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder={
                      state.role === "employer"
                        ? t("auth.fullNameEmployer")
                        : t("auth.fullNameStudent")
                    }
                    value={state.name}
                    onChange={(e) => set("name", e.target.value)}
                    className="pl-9"
                  />
                </div>
              )}
              <div className="relative">
                <Mail className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  type="email"
                  placeholder={t("common.email")}
                  value={state.email}
                  onChange={(e) => set("email", e.target.value)}
                  className="pl-9"
                  required
                />
              </div>
              <div className="relative">
                <Lock className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  type="password"
                  placeholder={t("common.password")}
                  value={state.password}
                  onChange={(e) => set("password", e.target.value)}
                  className="pl-9"
                  required
                  minLength={state.isRegister ? 8 : 6}
                />
              </div>

              {state.isRegister && (
                <div className="space-y-3 text-[13px] text-muted-foreground">
                  <ConsentCheckbox
                    checked={state.acceptLegal}
                    onChange={(v) => set("acceptLegal", v)}
                  >
                    {t("auth.legalIntro")}
                    <LegalLink href="/legal/privacy">{t("auth.legalLinkPrivacy")}</LegalLink>
                    {t("auth.legalComma")}
                    <LegalLink href="/legal/terms">{t("auth.legalLinkTerms")}</LegalLink>
                    {t("auth.legalAndGive")}
                    <LegalLink href="/legal/consent">{t("auth.legalLinkConsent")}</LegalLink>
                    {t("auth.legalTail")}
                  </ConsentCheckbox>
                  <ConsentCheckbox
                    checked={state.acceptMarketing}
                    onChange={(v) => set("acceptMarketing", v)}
                  >
                    {t("auth.legalMarketingIntro")}
                    <LegalLink href="/legal/consent-marketing">
                      {t("auth.legalMarketingLink")}
                    </LegalLink>
                    {t("auth.legalMarketingTail")}
                  </ConsentCheckbox>
                </div>
              )}

              {state.error && (
                <p className="text-sm text-destructive">{state.error}</p>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={state.loading || (state.isRegister && !state.acceptLegal)}
              >
                {state.loading
                  ? t("common.loading")
                  : state.isRegister
                    ? t("common.register")
                    : t("common.login")}
              </Button>
            </form>

            <div className="mt-4 text-center text-sm">
              <span className="text-muted-foreground">
                {state.isRegister ? t("auth.haveAccount") : t("auth.noAccount")}{" "}
              </span>
              <button
                type="button"
                onClick={() => set("isRegister", !state.isRegister)}
                className="font-medium text-primary hover:underline"
              >
                {state.isRegister ? t("auth.loginNow") : t("auth.registerNow")}
              </button>
            </div>

            {!state.isRegister && (
              <div className="mt-6">
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-border" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-card px-2 text-muted-foreground">
                      {t("auth.orContinueWith")}
                    </span>
                  </div>
                </div>
                <div className="mt-4 flex justify-center gap-4">
                  <a
                    href="/api/auth/oauth/yandex/authorize"
                    className="grid h-14 w-14 place-items-center rounded-xl border-2 border-border bg-card transition-all hover:border-primary/50 hover:shadow-md"
                    title={t("auth.oauthYandex")}
                  >
                    <span className="text-base font-semibold">Я</span>
                  </a>
                  <a
                    href="/api/auth/oauth/github/authorize"
                    className="grid h-14 w-14 place-items-center rounded-xl border-2 border-border bg-card transition-all hover:border-primary/50 hover:shadow-md"
                    title={t("auth.oauthGitHub")}
                  >
                    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor">
                      <path d="M12 .5C5.7.5.5 5.7.5 12c0 5.1 3.3 9.4 7.9 10.9.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.4-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.4-2.3 1.2-3.2-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2.9-.3 1.9-.4 2.9-.4 1 0 2 .1 2.9.4 2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.7.8 1.2 1.9 1.2 3.2 0 4.5-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6 4.6-1.5 7.9-5.8 7.9-10.9C23.5 5.7 18.3.5 12 .5z" />
                    </svg>
                  </a>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function LegalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="whitespace-nowrap font-medium text-primary hover:underline"
    >
      {children}
    </a>
  );
}

interface ConsentProps {
  checked: boolean;
  onChange: (value: boolean) => void;
  children: React.ReactNode;
}

function ConsentCheckbox({ checked, onChange, children }: ConsentProps) {
  return (
    <label className="group flex cursor-pointer items-start gap-2.5">
      <span className="relative mt-[3px] flex h-[18px] w-[18px] shrink-0 items-center justify-center">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span className="h-[18px] w-[18px] rounded-[5px] border-2 border-border bg-background transition-colors peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40" />
        <svg
          viewBox="0 0 20 20"
          className="pointer-events-none absolute h-3 w-3 text-primary-foreground opacity-0 transition-opacity peer-checked:opacity-100"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="4 10 8.5 14.5 16 6.5" />
        </svg>
      </span>
      <span className="leading-[1.5] text-justify [text-align-last:left] hyphens-auto">
        {children}
      </span>
    </label>
  );
}

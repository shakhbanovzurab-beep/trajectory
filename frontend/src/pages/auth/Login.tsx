import { FormEvent, useCallback, useReducer, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AtSign, Mail, User } from "lucide-react";

import { AuthTopControls } from "@/components/auth/AuthTopControls";
import { BrandHeader } from "@/components/auth/BrandHeader";
import { LegalCheckboxes } from "@/components/auth/LegalCheckboxes";
import { OAuthSocialButtons } from "@/components/auth/OAuthSocialButtons";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { RoleSelector } from "@/components/auth/RoleSelector";
import { UsernameField } from "@/components/auth/UsernameField";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import type { TokenResponse, UserPublic } from "@/types/api";

type Role = "student" | "employer";
type UsernameStatus = "idle" | "checking" | "available" | "taken" | "invalid";

interface State {
  isRegister: boolean;
  loading: boolean;
  email: string;
  loginIdentifier: string;
  password: string;
  name: string;
  username: string;
  role: Role;
  acceptLegal: boolean;
  acceptMarketing: boolean;
  error: string | null;
}

const INITIAL: State = {
  isRegister: false,
  loading: false,
  email: "",
  loginIdentifier: "",
  password: "",
  name: "",
  username: "",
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

  const [state, dispatch] = useReducer(reducer, {
    ...INITIAL,
    isRegister: params.get("register") === "true" || location.pathname === "/register",
  });
  const set = <K extends keyof State>(field: K, value: State[K]) =>
    dispatch({ field, value });
  const [unameStatus, setUnameStatus] = useState<UsernameStatus>("idle");
  const handleUsernameStatus = useCallback((s: UsernameStatus) => setUnameStatus(s), []);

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
              username:
                state.role === "student" ? state.username.trim().toLowerCase() : null,
            },
            false,
          )
        : await api.post<TokenResponse>(
            "/api/auth/login",
            { login: state.loginIdentifier.trim(), password: state.password },
            false,
          );
      setTokens(tokens);
      const user = await api.get<UserPublic>("/api/auth/me");
      setUser(user);
      if (state.isRegister || !user.is_email_verified) {
        navigate("/verify-email", { replace: true });
        return;
      }
      navigate(destinationFor(user.role), { replace: true });
    } catch (err) {
      set("error", err instanceof ApiError ? err.detail : t("common.error"));
    } finally {
      set("loading", false);
    }
  }

  const submitDisabled =
    state.loading ||
    (state.isRegister && !state.acceptLegal) ||
    (state.isRegister && state.role === "student" && unameStatus !== "available");

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <AuthTopControls />
      <div className="w-full max-w-sm space-y-6">
        <BrandHeader />
        {state.isRegister && (
          <RoleSelector value={state.role} onChange={(r) => set("role", r)} />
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
              {state.isRegister && state.role === "student" && (
                <UsernameField
                  value={state.username}
                  onChange={(v) => set("username", v)}
                  onStatus={handleUsernameStatus}
                />
              )}
              {state.isRegister ? (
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
              ) : (
                <div className="relative">
                  <AtSign className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder={t("auth.loginIdentifier")}
                    value={state.loginIdentifier}
                    onChange={(e) => set("loginIdentifier", e.target.value)}
                    className="pl-9"
                    autoComplete="username"
                    required
                  />
                </div>
              )}
              <PasswordInput
                placeholder={t("common.password")}
                value={state.password}
                onChange={(e) => set("password", e.target.value)}
                required
                minLength={state.isRegister ? 8 : 6}
                autoComplete={state.isRegister ? "new-password" : "current-password"}
              />
              {!state.isRegister && (
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-border" />
                  </div>
                  <div className="relative flex justify-end">
                    <Link
                      to="/forgot-password"
                      className="bg-card pl-3 text-xs text-muted-foreground transition-colors hover:text-primary"
                    >
                      {t("auth.forgotPassword")}
                    </Link>
                  </div>
                </div>
              )}
              {state.isRegister && (
                <LegalCheckboxes
                  acceptLegal={state.acceptLegal}
                  acceptMarketing={state.acceptMarketing}
                  onLegalChange={(v) => set("acceptLegal", v)}
                  onMarketingChange={(v) => set("acceptMarketing", v)}
                />
              )}
              {state.error && <p className="text-sm text-destructive">{state.error}</p>}
              <Button type="submit" className="w-full" disabled={submitDisabled}>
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

            {!state.isRegister && <OAuthSocialButtons />}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}


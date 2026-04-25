import { FormEvent, useEffect, useReducer } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Mail } from "lucide-react";

import { AuthTopControls } from "@/components/auth/AuthTopControls";
import { BrandHeader } from "@/components/auth/BrandHeader";
import { CodeInput } from "@/components/auth/CodeInput";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError, api } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import type { UserPublic } from "@/types/api";

const RESEND_COOLDOWN = 30;

interface State {
  code: string;
  error: string | null;
  pending: boolean;
  cooldown: number;
  resending: boolean;
}

type Action =
  | { type: "field"; field: keyof State; value: unknown }
  | { type: "tick" }
  | { type: "reset-cooldown" };

const INITIAL: State = {
  code: "",
  error: null,
  pending: false,
  cooldown: RESEND_COOLDOWN,
  resending: false,
};

function reducer(state: State, action: Action): State {
  if (action.type === "field") return { ...state, [action.field]: action.value };
  if (action.type === "tick") return { ...state, cooldown: Math.max(0, state.cooldown - 1) };
  return { ...state, cooldown: RESEND_COOLDOWN };
}

function destinationFor(role: UserPublic["role"]): string {
  if (role === "employer") return "/employer/onboarding";
  if (role === "admin" || role === "moderator" || role === "superadmin") return "/admin";
  return "/student/onboarding";
}

export default function VerifyEmail() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const [state, dispatch] = useReducer(reducer, INITIAL);
  const set = <K extends keyof State>(field: K, value: State[K]) =>
    dispatch({ type: "field", field, value });

  useEffect(() => {
    if (state.cooldown <= 0) return;
    const timer = setTimeout(() => dispatch({ type: "tick" }), 1000);
    return () => clearTimeout(timer);
  }, [state.cooldown]);

  useEffect(() => {
    if (user?.is_email_verified) {
      navigate(destinationFor(user.role), { replace: true });
    }
  }, [user, navigate]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    set("error", null);
    set("pending", true);
    try {
      const updated = await api.post<UserPublic>("/api/auth/email/verify-code", {
        code: state.code,
      });
      setUser(updated);
      navigate(destinationFor(updated.role), { replace: true });
    } catch (err) {
      set("error", err instanceof ApiError ? err.detail : t("common.error"));
    } finally {
      set("pending", false);
    }
  }

  async function resend() {
    set("resending", true);
    set("error", null);
    try {
      await api.post<void>("/api/auth/email/send-code", {});
      dispatch({ type: "reset-cooldown" });
    } catch (err) {
      set("error", err instanceof ApiError ? err.detail : t("common.error"));
    } finally {
      set("resending", false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <AuthTopControls />
      <div className="w-full max-w-sm space-y-6">
        <BrandHeader subtitle={t("verify.title")} />
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-primary/10">
            <Mail className="h-6 w-6 text-primary" />
          </div>
          <p className="text-sm text-muted-foreground">
            {t("verify.subtitle")}{" "}
            <span className="font-medium text-foreground">{user?.email}</span>
          </p>
        </div>
        <Card>
          <CardContent className="space-y-5 pt-6">
            <form onSubmit={submit} className="space-y-5">
              <CodeInput
                value={state.code}
                onChange={(v) => set("code", v)}
                disabled={state.pending}
              />
              {state.error && (
                <p className="text-center text-sm text-destructive">{state.error}</p>
              )}
              <Button
                type="submit"
                className="w-full"
                disabled={state.pending || state.code.length !== 6}
              >
                {state.pending ? t("common.loading") : t("verify.confirm")}
              </Button>
            </form>
            <div className="text-center text-sm">
              {state.cooldown > 0 ? (
                <span className="text-muted-foreground">
                  {t("verify.resendIn", { seconds: state.cooldown })}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={resend}
                  disabled={state.resending}
                  className="font-medium text-primary hover:underline disabled:opacity-60"
                >
                  {state.resending ? t("common.loading") : t("verify.resend")}
                </button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

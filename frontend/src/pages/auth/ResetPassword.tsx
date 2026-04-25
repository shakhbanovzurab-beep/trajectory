import { FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";

import { AuthTopControls } from "@/components/auth/AuthTopControls";
import { BrandHeader } from "@/components/auth/BrandHeader";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError, api } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import type { TokenResponse } from "@/types/api";

export default function ResetPassword() {
  const { token = "" } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const setTokens = useAppStore((s) => s.setTokens);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError(t("auth.passwordMismatch"));
      return;
    }
    setPending(true);
    try {
      const tokens = await api.post<TokenResponse>(
        "/api/auth/reset-password",
        { token, new_password: password },
        false,
      );
      setTokens(tokens);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("common.error"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <AuthTopControls />
      <div className="w-full max-w-sm space-y-6">
        <BrandHeader subtitle={t("auth.resetTitle")} />
        <Card>
          <CardContent className="space-y-4 pt-6">
            <form onSubmit={submit} className="space-y-4">
              <PasswordInput
                placeholder={t("auth.newPassword")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
              />
              <PasswordInput
                placeholder={t("auth.confirmPassword")}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
              />
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button
                type="submit"
                className="w-full"
                disabled={pending || password.length < 8 || !confirm}
              >
                {pending ? t("common.loading") : t("auth.changePassword")}
              </Button>
              <div className="text-center text-sm">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="h-3 w-3" /> {t("common.back")}
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Mail } from "lucide-react";

import { AuthTopControls } from "@/components/auth/AuthTopControls";
import { BrandHeader } from "@/components/auth/BrandHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";

interface SuccessResponse {
  message: string;
  dev_token: string | null;
}

export default function ForgotPassword() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<SuccessResponse | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const response = await api.post<SuccessResponse>(
        "/api/auth/forgot-password",
        { email },
        false,
      );
      setSent(response);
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
        <BrandHeader subtitle={t("auth.forgotTitle")} />
        <Card>
          <CardContent className="space-y-4 pt-6">
            {sent ? (
              <>
                <p className="text-sm text-muted-foreground">{sent.message}</p>
                {sent.dev_token && import.meta.env.DEV && (
                  <div className="rounded-md border border-border bg-muted/50 p-3 text-xs">
                    <p className="mb-1 font-medium text-foreground">{t("auth.devTokenHint")}</p>
                    <Link
                      to={`/reset-password/${sent.dev_token}`}
                      className="break-all text-primary underline"
                    >
                      /reset-password/{sent.dev_token}
                    </Link>
                  </div>
                )}
                <div className="text-center">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
                  >
                    <ArrowLeft className="h-3 w-3" /> {t("common.back")}
                  </Link>
                </div>
              </>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <p className="text-sm text-muted-foreground">{t("auth.forgotDesc")}</p>
                <div className="relative">
                  <Mail className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="email"
                    placeholder={t("common.email")}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
                <Button type="submit" className="w-full" disabled={pending || !email}>
                  {pending ? t("common.loading") : t("auth.sendResetLink")}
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
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

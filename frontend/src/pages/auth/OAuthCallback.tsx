import { useEffect, useReducer } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { BrandHeader } from "@/components/auth/BrandHeader";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError, api } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import type { TokenResponse } from "@/types/api";

type State = { status: "pending" | "error"; error: string | null };
type Action = { type: "fail"; error: string };

function reducer(_: State, action: Action): State {
  return { status: "error", error: action.error };
}

export default function OAuthCallback() {
  const { provider } = useParams<{ provider: string }>();
  const [params] = useSearchParams();
  const setTokens = useAppStore((s) => s.setTokens);
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(reducer, { status: "pending", error: null });
  const { t } = useTranslation();

  useEffect(() => {
    const code = params.get("code");
    const oauthState = params.get("state");
    if (!provider || !code || !oauthState) {
      dispatch({ type: "fail", error: t("auth.invalidCallback") });
      return;
    }
    const url =
      `/api/auth/oauth/${provider}/callback` +
      `?code=${encodeURIComponent(code)}&state=${encodeURIComponent(oauthState)}`;
    api
      .get<TokenResponse>(url, false)
      .then((tokens) => {
        setTokens(tokens);
        navigate("/student", { replace: true });
      })
      .catch((err) => {
        dispatch({
          type: "fail",
          error: err instanceof ApiError ? err.detail : t("common.error"),
        });
      });
  }, [provider, params, setTokens, navigate, t]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm space-y-6">
        <BrandHeader subtitle={t("auth.oauthFinishing", { provider: provider ?? "OAuth" })} />
        <Card>
          <CardContent className="space-y-3 pt-6 text-center">
            {state.status === "error" ? (
              <p className="text-sm text-destructive">{state.error}</p>
            ) : (
              <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

import { useEffect, useReducer } from "react";
import { AtSign, CheckCircle, Loader2, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { UsernameCheck } from "@/types/api";

const USERNAME_RE = /^[a-z][a-z0-9_]{2,29}$/;

type Status = "idle" | "checking" | "available" | "taken" | "invalid";

interface State {
  status: Status;
}

type Action = { type: "set"; status: Status };

function reducer(_: State, action: Action): State {
  return { status: action.status };
}

interface UsernameFieldProps {
  value: string;
  onChange: (value: string) => void;
  onStatus: (status: Status) => void;
}

export function UsernameField({ value, onChange, onStatus }: UsernameFieldProps) {
  const { t } = useTranslation();
  const [state, dispatch] = useReducer(reducer, { status: "idle" });

  useEffect(() => {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) {
      dispatch({ type: "set", status: "idle" });
      onStatus("idle");
      return;
    }
    if (!USERNAME_RE.test(trimmed)) {
      dispatch({ type: "set", status: "invalid" });
      onStatus("invalid");
      return;
    }
    dispatch({ type: "set", status: "checking" });
    onStatus("checking");
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .get<UsernameCheck>(
          `/api/usernames/check?username=${encodeURIComponent(trimmed)}`,
          false,
        )
        .then((data) => {
          if (cancelled) return;
          const next: Status = !data.valid
            ? "invalid"
            : data.available
              ? "available"
              : "taken";
          dispatch({ type: "set", status: next });
          onStatus(next);
        })
        .catch(() => {
          if (cancelled) return;
          dispatch({ type: "set", status: "idle" });
          onStatus("idle");
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, onStatus]);

  const status = state.status;

  return (
    <div>
      <div className="relative">
        <AtSign className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder={t("auth.usernamePlaceholder")}
          value={value}
          onChange={(e) =>
            onChange(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))
          }
          className={cn(
            "pl-9 pr-9",
            status === "available" && "border-green-500",
            (status === "taken" || status === "invalid") && "border-red-400",
          )}
          maxLength={30}
          required
        />
        <div className="absolute right-2.5 top-2.5">
          {status === "checking" && (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          )}
          {status === "available" && <CheckCircle className="h-4 w-4 text-green-500" />}
          {(status === "taken" || status === "invalid") && (
            <XCircle className="h-4 w-4 text-red-400" />
          )}
        </div>
      </div>
      {(status === "available" || status === "taken" || status === "invalid") && (
        <p className="mt-1 text-xs">
          {status === "available" && (
            <span className="text-green-600">{t("auth.usernameAvailable")}</span>
          )}
          {status === "taken" && (
            <span className="text-red-500">{t("auth.usernameTaken")}</span>
          )}
          {status === "invalid" && (
            <span className="text-red-500">{t("auth.usernameInvalid")}</span>
          )}
        </p>
      )}
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Users } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import type { Application, ApplicationStatus, DirectThread } from "@/types/api";

const QUERY_KEY = ["employer", "applications"];

const STATUS_OPTIONS: ApplicationStatus[] = [
  "shortlisted",
  "interview",
  "offer",
  "accepted",
  "rejected",
];

const STATUS_VARIANT: Record<ApplicationStatus, "default" | "secondary" | "destructive"> = {
  new: "secondary",
  shortlisted: "default",
  interview: "default",
  offer: "default",
  accepted: "default",
  rejected: "destructive",
  withdrawn: "destructive",
};

export default function EmployerCandidates() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const openThread = useMutation({
    mutationFn: (vars: { peer_id: number; application_id: number }) =>
      api.post<DirectThread>("/api/threads", vars),
    onSuccess: (thread) => {
      void qc.invalidateQueries({ queryKey: ["me", "threads"] });
      navigate(`/employer/messages?thread=${thread.id}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const list = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => api.get<Application[]>("/api/employer/applications"),
  });

  const updateStatus = useMutation({
    mutationFn: (vars: { id: number; status: ApplicationStatus }) =>
      api.patch<Application>(`/api/employer/applications/${vars.id}/status`, {
        status: vars.status,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success(t("applications.statusUpdated"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <header>
        <h1 className="text-2xl font-semibold">{t("nav.candidates")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("applications.empSubtitle")}</p>
      </header>
      {list.isLoading && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
      {list.data && list.data.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Users className="h-10 w-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("applications.empEmpty")}</p>
          </CardContent>
        </Card>
      )}
      <div className="grid gap-3">
        {list.data?.map((a) => (
          <Card key={a.id}>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="text-base">
                  {a.student_full_name || a.student_username || `#${a.student_id}`}
                  {a.student_username && (
                    <span className="ml-2 text-sm font-normal text-muted-foreground">
                      @{a.student_username}
                    </span>
                  )}
                </CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  {a.vacancy_title} · {new Date(a.created_at).toLocaleString()}
                </p>
              </div>
              <Badge variant={STATUS_VARIANT[a.status]}>
                {t(`applications.status.${a.status}`)}
              </Badge>
            </CardHeader>
            {a.cover_letter && (
              <CardContent className="space-y-3">
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                  {a.cover_letter}
                </p>
                <div className="flex items-center gap-2">
                  <Select
                    value={a.status}
                    onValueChange={(value) =>
                      updateStatus.mutate({ id: a.id, status: value as ApplicationStatus })
                    }
                  >
                    <SelectTrigger className="w-[200px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={a.status} disabled>
                        {t(`applications.status.${a.status}`)}
                      </SelectItem>
                      {STATUS_OPTIONS.filter((s) => s !== a.status).map((s) => (
                        <SelectItem key={s} value={s}>
                          {t(`applications.status.${s}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      openThread.mutate({ peer_id: a.student_id, application_id: a.id })
                    }
                    disabled={openThread.isPending}
                  >
                    {t("applications.message")}
                  </Button>
                </div>
              </CardContent>
            )}
          </Card>
        ))}
      </div>
    </section>
  );
}

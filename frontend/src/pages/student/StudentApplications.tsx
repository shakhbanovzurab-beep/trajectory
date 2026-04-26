import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Newspaper } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { Application, ApplicationStatus, DirectThread } from "@/types/api";

const QUERY_KEY = ["me", "applications"];

const STATUS_VARIANT: Record<ApplicationStatus, "default" | "secondary" | "destructive"> = {
  new: "secondary",
  shortlisted: "default",
  interview: "default",
  offer: "default",
  accepted: "default",
  rejected: "destructive",
  withdrawn: "destructive",
};

export default function StudentApplications() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const openThread = useMutation({
    mutationFn: (vars: { peer_id: number; application_id: number }) =>
      api.post<DirectThread>("/api/threads", vars),
    onSuccess: (thread) => {
      void qc.invalidateQueries({ queryKey: ["me", "threads"] });
      navigate(`/student/messages?thread=${thread.id}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const list = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => api.get<Application[]>("/api/me/applications"),
  });

  const withdraw = useMutation({
    mutationFn: (id: number) => api.delete<Application>(`/api/me/applications/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success(t("applications.withdrawn"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section className="mx-auto max-w-3xl space-y-6 px-6 py-10">
      <header>
        <h1 className="text-2xl font-semibold">{t("applications.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("applications.studSubtitle")}</p>
      </header>
      {list.isLoading && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
      {list.data && list.data.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Newspaper className="h-10 w-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("applications.studEmpty")}</p>
            <Button asChild>
              <Link to="/student/vacancies">{t("vacancies.feedTitle")}</Link>
            </Button>
          </CardContent>
        </Card>
      )}
      <div className="grid gap-3">
        {list.data?.map((a) => (
          <Card key={a.id}>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  <Link to={`/student/vacancies/${a.vacancy_id}`} className="hover:underline">
                    {a.vacancy_title}
                  </Link>
                </CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Date(a.created_at).toLocaleString()}
                </p>
              </div>
              <Badge variant={STATUS_VARIANT[a.status]}>
                {t(`applications.status.${a.status}`)}
              </Badge>
            </CardHeader>
            <CardContent className="flex items-center gap-2">
              {a.vacancy_employer_id > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    openThread.mutate({
                      peer_id: a.vacancy_employer_id,
                      application_id: a.id,
                    })
                  }
                  disabled={openThread.isPending}
                >
                  {t("applications.message")}
                </Button>
              )}
              {a.status !== "accepted" &&
                a.status !== "rejected" &&
                a.status !== "withdrawn" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => withdraw.mutate(a.id)}
                    disabled={withdraw.isPending}
                  >
                    {t("applications.withdraw")}
                  </Button>
                )}
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}

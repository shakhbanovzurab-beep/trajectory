import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Briefcase, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { Vacancy } from "@/types/api";

const QUERY_KEY = ["employer", "vacancies"];

const STATUS_VARIANT: Record<Vacancy["status"], "default" | "secondary" | "destructive"> = {
  draft: "secondary",
  published: "default",
  closed: "destructive",
};

export default function EmployerVacancies() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const list = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => api.get<Vacancy[]>("/api/employer/vacancies"),
  });

  const publish = useMutation({
    mutationFn: (id: number) => api.post<Vacancy>(`/api/employer/vacancies/${id}/publish`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success(t("vacancies.published"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const close = useMutation({
    mutationFn: (id: number) => api.post<Vacancy>(`/api/employer/vacancies/${id}/close`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success(t("vacancies.closed"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.delete<void>(`/api/employer/vacancies/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success(t("vacancies.deleted"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{t("vacancies.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("vacancies.empSubtitle")}</p>
        </div>
        <Button asChild>
          <Link to="/employer/vacancies/new">
            <Plus className="mr-2 h-4 w-4" /> {t("vacancies.create")}
          </Link>
        </Button>
      </header>

      {list.isLoading && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
      {list.data && list.data.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Briefcase className="h-10 w-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("vacancies.empEmpty")}</p>
            <Button asChild>
              <Link to="/employer/vacancies/new">
                <Plus className="mr-2 h-4 w-4" /> {t("vacancies.create")}
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4">
        {list.data?.map((v) => (
          <Card key={v.id}>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="truncate">{v.title}</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t(`vacancies.format.${v.format}`)} · {v.places} {t("vacancies.places")}
                  {v.paid && ` · ${t("vacancies.paid")}`}
                </p>
              </div>
              <Badge variant={STATUS_VARIANT[v.status]}>{t(`vacancies.status.${v.status}`)}</Badge>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to={`/employer/vacancies/${v.id}/edit`}>{t("common.edit")}</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to={`/employer/vacancies/${v.id}/applications`}>
                  {t("vacancies.candidates")}
                </Link>
              </Button>
              {v.status !== "published" ? (
                <Button
                  size="sm"
                  onClick={() => publish.mutate(v.id)}
                  disabled={publish.isPending}
                >
                  <Eye className="mr-2 h-4 w-4" /> {t("vacancies.publish")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => close.mutate(v.id)}
                  disabled={close.isPending}
                >
                  <EyeOff className="mr-2 h-4 w-4" /> {t("vacancies.close")}
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                onClick={() => remove.mutate(v.id)}
                disabled={remove.isPending}
              >
                <Trash2 className="mr-2 h-4 w-4" /> {t("common.delete")}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}

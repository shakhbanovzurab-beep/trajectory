import { FormEvent, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, api } from "@/lib/api";
import type { Application, Vacancy } from "@/types/api";

export default function StudentVacancyDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [letter, setLetter] = useState("");
  const [error, setError] = useState<string | null>(null);

  const detail = useQuery({
    queryKey: ["vacancy", id],
    queryFn: () => api.get<Vacancy>(`/api/vacancies/${id}`),
    enabled: !!id,
  });

  const apply = useMutation({
    mutationFn: () =>
      api.post<Application>("/api/applications", {
        vacancy_id: Number(id),
        cover_letter: letter,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["vacancies"] });
      void qc.invalidateQueries({ queryKey: ["me", "applications"] });
      toast.success(t("vacancies.applied"));
      navigate("/student/applications");
    },
    onError: (err: Error) => {
      const detailMsg = err instanceof ApiError ? err.detail : t("common.error");
      setError(detailMsg);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    apply.mutate();
  }

  const v = detail.data;
  if (detail.isLoading) {
    return <p className="p-10 text-sm text-muted-foreground">{t("common.loading")}</p>;
  }
  if (!v) {
    return <p className="p-10 text-sm text-destructive">{t("common.error")}</p>;
  }

  return (
    <section className="mx-auto max-w-3xl space-y-6 px-6 py-10">
      <Button asChild variant="ghost" size="sm">
        <a href="/student/vacancies">
          <ArrowLeft className="mr-1 h-4 w-4" /> {t("common.back")}
        </a>
      </Button>

      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">{v.title}</CardTitle>
          <p className="text-sm text-muted-foreground">{v.employer_name}</p>
          <div className="flex flex-wrap gap-1.5 pt-2">
            <Badge variant="secondary">{t(`vacancies.format.${v.format}`)}</Badge>
            {v.paid && <Badge>{t("vacancies.paid")}</Badge>}
            <Badge variant="outline">
              {v.places} {t("vacancies.places")}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 text-sm">
          {v.tasks && (
            <Section title={t("vacancies.fields.tasks")}>{v.tasks}</Section>
          )}
          {v.requirements && (
            <Section title={t("vacancies.fields.requirements")}>{v.requirements}</Section>
          )}
          {v.required_skills.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-sm font-semibold">
                {t("vacancies.fields.skills")}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {v.required_skills.map((skill) => (
                  <Badge key={skill} variant="secondary">
                    {skill}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          {v.payment_terms && (
            <Section title={t("vacancies.fields.paymentTerms")}>{v.payment_terms}</Section>
          )}
          {v.period_label && (
            <Section title={t("vacancies.fields.periodLabel")}>{v.period_label}</Section>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("vacancies.applyTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-3">
            <Label htmlFor="cover">{t("vacancies.coverLetter")}</Label>
            <Textarea
              id="cover"
              rows={4}
              value={letter}
              onChange={(e) => setLetter(e.target.value)}
              placeholder={t("vacancies.coverPlaceholder")}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={apply.isPending}>
              {apply.isPending ? t("common.loading") : t("vacancies.apply")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-1.5 text-sm font-semibold">{title}</h3>
      <p className="whitespace-pre-wrap text-muted-foreground">{children}</p>
    </div>
  );
}

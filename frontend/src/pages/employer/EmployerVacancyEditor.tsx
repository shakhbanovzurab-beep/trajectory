import { FormEvent, useEffect, useReducer } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, api } from "@/lib/api";
import type { Vacancy, VacancyFormat, VacancyVisibility } from "@/types/api";

interface State {
  title: string;
  description: string;
  tasks: string;
  requirements: string;
  required_skills: string;
  paid: boolean;
  payment_terms: string;
  places: string;
  format: VacancyFormat;
  period_label: string;
  start_date: string;
  end_date: string;
  course_filter: string;
  visibility: VacancyVisibility;
  pending: boolean;
  error: string | null;
}

type Action =
  | { type: "set"; field: keyof State; value: unknown }
  | { type: "load"; vacancy: Vacancy };

const INITIAL: State = {
  title: "",
  description: "",
  tasks: "",
  requirements: "",
  required_skills: "",
  paid: false,
  payment_terms: "",
  places: "1",
  format: "office",
  period_label: "",
  start_date: "",
  end_date: "",
  course_filter: "",
  visibility: "own_university",
  pending: false,
  error: null,
};

function reducer(state: State, action: Action): State {
  if (action.type === "set") return { ...state, [action.field]: action.value };
  return {
    ...state,
    title: action.vacancy.title,
    description: action.vacancy.description,
    tasks: action.vacancy.tasks,
    requirements: action.vacancy.requirements,
    required_skills: action.vacancy.required_skills.join(", "),
    paid: action.vacancy.paid,
    payment_terms: action.vacancy.payment_terms,
    places: String(action.vacancy.places),
    format: action.vacancy.format,
    period_label: action.vacancy.period_label,
    start_date: action.vacancy.start_date ?? "",
    end_date: action.vacancy.end_date ?? "",
    course_filter: action.vacancy.course_filter.join(","),
    visibility: action.vacancy.visibility,
  };
}

export default function EmployerVacancyEditor() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEdit = !!id;
  const [state, dispatch] = useReducer(reducer, INITIAL);
  const set = <K extends keyof State>(field: K, value: State[K]) =>
    dispatch({ type: "set", field, value });

  const detail = useQuery({
    queryKey: ["employer", "vacancy", id],
    queryFn: () => api.get<Vacancy>(`/api/vacancies/${id}`),
    enabled: isEdit,
  });

  useEffect(() => {
    if (detail.data) dispatch({ type: "load", vacancy: detail.data });
  }, [detail.data]);

  function parseSkills(raw: string): string[] {
    return raw.split(",").flatMap((s) => {
      const trimmed = s.trim();
      return trimmed ? [trimmed] : [];
    });
  }

  function parseCourses(raw: string): number[] {
    return raw.split(",").flatMap((s) => {
      const num = Number(s.trim());
      return Number.isFinite(num) && num >= 1 && num <= 6 ? [num] : [];
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    set("error", null);
    set("pending", true);
    const payload = {
      title: state.title,
      description: state.description,
      tasks: state.tasks,
      requirements: state.requirements,
      required_skills: parseSkills(state.required_skills),
      paid: state.paid,
      payment_terms: state.payment_terms,
      places: Math.max(1, Math.min(999, Number(state.places) || 1)),
      format: state.format,
      period_label: state.period_label,
      start_date: state.start_date || null,
      end_date: state.end_date || null,
      course_filter: parseCourses(state.course_filter),
      visibility: state.visibility,
    };
    try {
      if (isEdit) {
        await api.put(`/api/employer/vacancies/${id}`, payload);
        toast.success(t("vacancies.updated"));
      } else {
        await api.post("/api/employer/vacancies", payload);
        toast.success(t("vacancies.created"));
      }
      navigate("/employer/vacancies");
    } catch (err) {
      set("error", err instanceof ApiError ? err.detail : t("common.error"));
    } finally {
      set("pending", false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl space-y-6 px-6 py-10">
      <Button asChild variant="ghost" size="sm">
        <a href="/employer/vacancies">
          <ArrowLeft className="mr-1 h-4 w-4" /> {t("common.back")}
        </a>
      </Button>
      <Card>
        <CardHeader>
          <CardTitle>{isEdit ? t("vacancies.editTitle") : t("vacancies.newTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <Field label={t("vacancies.fields.title")} htmlFor="title">
              <Input
                id="title"
                value={state.title}
                onChange={(e) => set("title", e.target.value)}
                required
              />
            </Field>
            <Field label={t("vacancies.fields.tasks")} htmlFor="tasks">
              <Textarea
                id="tasks"
                rows={5}
                value={state.tasks}
                onChange={(e) => set("tasks", e.target.value)}
              />
            </Field>
            <Field label={t("vacancies.fields.requirements")} htmlFor="requirements">
              <Textarea
                id="requirements"
                rows={3}
                value={state.requirements}
                onChange={(e) => set("requirements", e.target.value)}
              />
            </Field>
            <Field label={t("vacancies.fields.skills")} htmlFor="skills">
              <Input
                id="skills"
                placeholder="Revit, AutoCAD, BIM"
                value={state.required_skills}
                onChange={(e) => set("required_skills", e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label={t("vacancies.fields.places")} htmlFor="places">
                <Input
                  id="places"
                  type="number"
                  min={1}
                  max={999}
                  value={state.places}
                  onChange={(e) => set("places", e.target.value)}
                />
              </Field>
              <Field label={t("vacancies.fields.format")} htmlFor="format">
                <select
                  id="format"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={state.format}
                  onChange={(e) => set("format", e.target.value as VacancyFormat)}
                >
                  <option value="office">{t("vacancies.format.office")}</option>
                  <option value="online">{t("vacancies.format.online")}</option>
                  <option value="hybrid">{t("vacancies.format.hybrid")}</option>
                </select>
              </Field>
              <Field label={t("vacancies.fields.visibility")} htmlFor="visibility">
                <select
                  id="visibility"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={state.visibility}
                  onChange={(e) => set("visibility", e.target.value as VacancyVisibility)}
                >
                  <option value="own_university">{t("vacancies.visibility.own")}</option>
                  <option value="cross_university">{t("vacancies.visibility.cross")}</option>
                  <option value="public">{t("vacancies.visibility.public")}</option>
                </select>
              </Field>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="paid"
                type="checkbox"
                checked={state.paid}
                onChange={(e) => set("paid", e.target.checked)}
                className="h-4 w-4"
              />
              <Label htmlFor="paid">{t("vacancies.fields.paid")}</Label>
            </div>
            {state.paid && (
              <Field label={t("vacancies.fields.paymentTerms")} htmlFor="paymentTerms">
                <Input
                  id="paymentTerms"
                  value={state.payment_terms}
                  onChange={(e) => set("payment_terms", e.target.value)}
                />
              </Field>
            )}
            <Field label={t("vacancies.fields.periodLabel")} htmlFor="period">
              <Input
                id="period"
                placeholder="например, период практики"
                value={state.period_label}
                onChange={(e) => set("period_label", e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("vacancies.fields.startDate")} htmlFor="start">
                <Input
                  id="start"
                  type="date"
                  value={state.start_date}
                  onChange={(e) => set("start_date", e.target.value)}
                />
              </Field>
              <Field label={t("vacancies.fields.endDate")} htmlFor="end">
                <Input
                  id="end"
                  type="date"
                  value={state.end_date}
                  onChange={(e) => set("end_date", e.target.value)}
                />
              </Field>
            </div>
            <Field label={t("vacancies.fields.courseFilter")} htmlFor="course">
              <Input
                id="course"
                placeholder="2,3,4"
                value={state.course_filter}
                onChange={(e) => set("course_filter", e.target.value)}
              />
            </Field>
            {state.error && <p className="text-sm text-destructive">{state.error}</p>}
            <Button type="submit" className="w-full" disabled={state.pending}>
              {state.pending ? t("common.loading") : t("common.save")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}

interface FieldProps {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}

function Field({ label, htmlFor, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

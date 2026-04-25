import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { BrandHeader } from "@/components/auth/BrandHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, api } from "@/lib/api";
import type { StudentProfile, UniversityPublic, UserPublic } from "@/types/api";
import { useAppStore } from "@/lib/store";

type Step = 1 | 2 | 3;

interface Draft {
  universitySlug: string;
  faculty: string;
  program: string;
  course: string;
  gpa: string;
  direction: string;
  goals: string;
  skills: string;
}

const INITIAL: Draft = {
  universitySlug: "",
  faculty: "",
  program: "",
  course: "",
  gpa: "",
  direction: "",
  goals: "",
  skills: "",
};

export default function StudentOnboarding() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>(1);
  const [draft, setDraft] = useState<Draft>(INITIAL);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const setUser = useAppStore((s) => s.setUser);
  const { t } = useTranslation();

  const universitiesQuery = useQuery({
    queryKey: ["universities"],
    queryFn: () => api.get<UniversityPublic[]>("/api/universities", false),
  });

  useEffect(() => {
    api
      .get<StudentProfile | null>("/api/me/student")
      .then((profile) => {
        if (!profile) return;
        setDraft((prev) => ({
          ...prev,
          faculty: profile.faculty,
          program: profile.program,
          course: profile.course?.toString() ?? "",
          gpa: profile.gpa?.toString() ?? "",
          direction: profile.direction,
          goals: profile.goals,
          skills: profile.skills.join(", "),
        }));
      })
      .catch(() => undefined);
  }, []);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  async function savePartial() {
    await api.put("/api/me/student", {
      faculty: draft.faculty,
      program: draft.program,
      course: parseInRange(draft.course, 1, 6),
      gpa: parseInRange(draft.gpa.replace(",", "."), 0, 5),
      direction: draft.direction,
      goals: draft.goals,
      skills: draft.skills.split(",").flatMap((s) => {
        const trimmed = s.trim();
        return trimmed ? [trimmed] : [];
      }),
      bio: "",
      portfolio_links: [],
      portfolio_files: [],
      video_url: "",
    });
  }

  function parseInRange(raw: string, min: number, max: number): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return null;
    if (num < min || num > max) return null;
    return num;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await savePartial();
      const user = await api.post<UserPublic>("/api/me/onboarding/complete", {
        university_slug: draft.universitySlug || null,
      });
      setUser(user);
      navigate("/student", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("common.error"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background p-4">
      <BrandHeader />
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t("onboarding.stepOf", { current: step, total: 3 })}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("onboarding.subtitle")}</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
        {step === 1 && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="university">{t("onboarding.university")}</Label>
              <select
                id="university"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={draft.universitySlug}
                onChange={(e) => update("universitySlug", e.target.value)}
                required
              >
                <option value="">{t("onboarding.universityChoose")}</option>
                {universitiesQuery.data?.map((u) => (
                  <option key={u.id} value={u.slug}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="faculty">{t("onboarding.faculty")}</Label>
              <Input
                id="faculty"
                value={draft.faculty}
                onChange={(e) => update("faculty", e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="program">{t("onboarding.program")}</Label>
              <Input
                id="program"
                value={draft.program}
                onChange={(e) => update("program", e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="course">{t("onboarding.course")}</Label>
                <Input
                  id="course"
                  type="number"
                  min={1}
                  max={6}
                  value={draft.course}
                  onChange={(e) => update("course", e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gpa">{t("onboarding.gpa")}</Label>
                <Input
                  id="gpa"
                  type="number"
                  step="0.01"
                  min={0}
                  max={5}
                  value={draft.gpa}
                  onChange={(e) => update("gpa", e.target.value)}
                />
              </div>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="direction">{t("onboarding.direction")}</Label>
              <Input
                id="direction"
                placeholder={t("onboarding.directionPlaceholder")}
                value={draft.direction}
                onChange={(e) => update("direction", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="goals">{t("onboarding.goalsLabel")}</Label>
              <Textarea
                id="goals"
                rows={4}
                value={draft.goals}
                onChange={(e) => update("goals", e.target.value)}
              />
            </div>
          </>
        )}
        {step === 3 && (
          <div className="space-y-1.5">
            <Label htmlFor="skills">{t("onboarding.skillsLabel")}</Label>
            <Textarea
              id="skills"
              rows={4}
              placeholder={t("onboarding.skillsPlaceholder")}
              value={draft.skills}
              onChange={(e) => update("skills", e.target.value)}
            />
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-between pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={step === 1 || pending}
            onClick={() => setStep((s) => (s > 1 ? ((s - 1) as Step) : s))}
          >
            {t("common.back")}
          </Button>
          {step < 3 ? (
            <Button
              type="button"
              onClick={async () => {
                try {
                  setPending(true);
                  await savePartial();
                  setStep((s) => (s + 1) as Step);
                } catch (err) {
                  setError(err instanceof ApiError ? err.detail : t("common.error"));
                } finally {
                  setPending(false);
                }
              }}
              disabled={pending}
            >
              {t("common.next")}
            </Button>
          ) : (
            <Button type="submit" disabled={pending}>
              {pending ? t("onboarding.finishing") : t("common.finish")}
            </Button>
          )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

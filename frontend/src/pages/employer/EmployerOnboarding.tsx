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
import type { EmployerProfile, UniversityPublic, UserPublic } from "@/types/api";
import { useAppStore } from "@/lib/store";

interface Draft {
  universitySlug: string;
  companyName: string;
  inn: string;
  industry: string;
  size: string;
  website: string;
  description: string;
  contactPerson: string;
  contactPhone: string;
}

const INITIAL: Draft = {
  universitySlug: "",
  companyName: "",
  inn: "",
  industry: "",
  size: "",
  website: "",
  description: "",
  contactPerson: "",
  contactPhone: "",
};

export default function EmployerOnboarding() {
  const navigate = useNavigate();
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
      .get<EmployerProfile | null>("/api/me/employer")
      .then((profile) => {
        if (!profile) return;
        setDraft((prev) => ({
          ...prev,
          companyName: profile.company_name,
          inn: profile.inn,
          industry: profile.industry,
          size: profile.size,
          website: profile.website,
          description: profile.description,
          contactPerson: profile.contact_person,
          contactPhone: profile.contact_phone,
        }));
      })
      .catch(() => undefined);
  }, []);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await api.put("/api/me/employer", {
        company_name: draft.companyName,
        inn: draft.inn,
        industry: draft.industry,
        size: draft.size,
        website: draft.website,
        description: draft.description,
        contact_person: draft.contactPerson,
        contact_phone: draft.contactPhone,
        logo_url: "",
      });
      const user = await api.post<UserPublic>("/api/me/onboarding/complete", {
        university_slug: draft.universitySlug || null,
      });
      setUser(user);
      navigate("/employer", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("common.error"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background p-4">
      <BrandHeader />
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle>{t("onboarding.employerTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("onboarding.employerSubtitle")}</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="university">{t("onboarding.employerPartner")}</Label>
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
          <Label htmlFor="companyName">{t("onboarding.companyName")}</Label>
          <Input
            id="companyName"
            value={draft.companyName}
            onChange={(e) => update("companyName", e.target.value)}
            required
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="inn">{t("onboarding.inn")}</Label>
            <Input id="inn" value={draft.inn} onChange={(e) => update("inn", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="size">{t("onboarding.size")}</Label>
            <Input
              id="size"
              placeholder={t("onboarding.sizeHint")}
              value={draft.size}
              onChange={(e) => update("size", e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="industry">{t("onboarding.industry")}</Label>
          <Input
            id="industry"
            value={draft.industry}
            onChange={(e) => update("industry", e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="website">{t("onboarding.website")}</Label>
          <Input
            id="website"
            type="url"
            value={draft.website}
            onChange={(e) => update("website", e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="contactPerson">{t("onboarding.contactPerson")}</Label>
            <Input
              id="contactPerson"
              value={draft.contactPerson}
              onChange={(e) => update("contactPerson", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contactPhone">{t("onboarding.contactPhone")}</Label>
            <Input
              id="contactPhone"
              type="tel"
              value={draft.contactPhone}
              onChange={(e) => update("contactPhone", e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="description">{t("onboarding.description")}</Label>
          <Textarea
            id="description"
            rows={4}
            value={draft.description}
            onChange={(e) => update("description", e.target.value)}
          />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? t("onboarding.savingPartial") : t("common.finish")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

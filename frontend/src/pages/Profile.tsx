import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AtSign, Briefcase, FileText, Mail, MapPin, User as UserIcon } from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type {
  EmployerProfile,
  StudentProfile,
  UniversityPublic,
  UserPublic,
} from "@/types/api";

function initials(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

const ROLE_LABELS: Record<string, string> = {
  student: "Студент",
  employer: "Работодатель",
  admin: "Администратор",
  moderator: "Модератор",
  superadmin: "Super-admin",
};

export default function Profile() {
  const user = useAppStore((s) => s.user);
  const { t } = useTranslation();
  if (!user) return null;
  return (
    <section className="mx-auto w-full max-w-5xl space-y-6 px-4 py-10 md:px-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{t("profile.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("profile.description")}</p>
      </header>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <SummaryCard user={user} />
        <PersonalInfoCard user={user} />
      </div>
      {user.role === "student" && <StudentProfileCard />}
      {user.role === "employer" && <EmployerProfileCard />}
    </section>
  );
}

interface CardProps {
  user: UserPublic;
}

function SummaryCard({ user }: CardProps) {
  const display = user.full_name || user.email;
  return (
    <Card className="md:col-span-1">
      <CardContent className="flex flex-col items-center pt-6 text-center">
        <Avatar className="mb-4 h-32 w-32">
          {user.avatar_url && <AvatarImage src={user.avatar_url} />}
          <AvatarFallback className="text-2xl">{initials(display)}</AvatarFallback>
        </Avatar>
        <h2 className="text-xl font-bold">{display}</h2>
        {user.username && (
          <p className="mb-1 text-sm font-medium text-primary">@{user.username}</p>
        )}
        <p className="mb-3 text-xs text-muted-foreground">{user.email}</p>
        <Badge variant="secondary" className="text-xs">
          {ROLE_LABELS[user.role] ?? user.role}
        </Badge>
      </CardContent>
    </Card>
  );
}

function PersonalInfoCard({ user }: CardProps) {
  const { t } = useTranslation();
  return (
    <Card className="md:col-span-2">
      <CardHeader>
        <CardTitle>{t("profile.personalInfo")}</CardTitle>
        <CardDescription>{t("profile.personalInfoDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ReadonlyField icon={UserIcon} label={t("profile.fullName")} value={user.full_name} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ReadonlyField icon={Mail} label={t("profile.email")} value={user.email} />
          <ReadonlyField
            icon={AtSign}
            label={t("profile.username")}
            value={user.username ? `@${user.username}` : "—"}
          />
        </div>
      </CardContent>
    </Card>
  );
}

interface ReadonlyFieldProps {
  icon: typeof UserIcon;
  label: string;
  value: string;
}

function ReadonlyField({ icon: Icon, label, value }: ReadonlyFieldProps) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="relative">
        <Icon className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={value} readOnly disabled className="pl-9" />
      </div>
    </div>
  );
}

interface FieldProps {
  label: string;
  defaultValue: string;
  icon?: typeof UserIcon;
  onCommit: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
}

function EditableField({ label, defaultValue, icon: Icon, onCommit, placeholder, multiline }: FieldProps) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="relative">
        {Icon && !multiline && (
          <Icon className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        )}
        {multiline ? (
          <Textarea
            defaultValue={defaultValue}
            placeholder={placeholder}
            onBlur={(e) => onCommit(e.target.value)}
            rows={4}
          />
        ) : (
          <Input
            defaultValue={defaultValue}
            placeholder={placeholder}
            onBlur={(e) => onCommit(e.target.value)}
            className={cn(Icon && "pl-9")}
          />
        )}
      </div>
    </div>
  );
}

const EMPTY_STUDENT: StudentProfile = {
  user_id: 0,
  faculty: "",
  program: "",
  course: null,
  gpa: null,
  bio: "",
  goals: "",
  direction: "",
  skills: [],
  portfolio_links: [],
  portfolio_files: [],
  video_url: "",
};

const EMPTY_EMPLOYER: EmployerProfile = {
  user_id: 0,
  company_name: "",
  inn: "",
  industry: "",
  size: "",
  logo_url: "",
  website: "",
  description: "",
  contact_person: "",
  contact_phone: "",
  verified: false,
};

function StudentProfileCard() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["me", "student"],
    queryFn: () => api.get<StudentProfile | null>("/api/me/student"),
  });
  const profile = data ?? EMPTY_STUDENT;
  const [skillsInput, setSkillsInput] = useState(() => profile.skills.join(", "));
  const mutation = useMutation({
    mutationFn: (payload: Partial<StudentProfile>) =>
      api.put<StudentProfile>("/api/me/student", { ...profile, ...payload }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["me", "student"] });
      toast.success(t("profile.saved"));
    },
    onError: () => toast.error(t("profile.error")),
  });
  const commit = (key: keyof StudentProfile, value: unknown) => {
    if (profile[key] === value) return;
    mutation.mutate({ [key]: value } as Partial<StudentProfile>);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="h-5 w-5" />
          {t("profile.studentTitle")}
        </CardTitle>
        <CardDescription>{t("profile.studentDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <EditableField
            label={t("profile.faculty")}
            defaultValue={profile.faculty}
            icon={MapPin}
            onCommit={(v) => commit("faculty", v)}
          />
          <EditableField
            label={t("profile.program")}
            defaultValue={profile.program}
            icon={Briefcase}
            onCommit={(v) => commit("program", v)}
          />
          <EditableField
            label={t("profile.direction")}
            defaultValue={profile.direction}
            onCommit={(v) => commit("direction", v)}
            placeholder={t("onboarding.directionPlaceholder")}
          />
          <SkillsField
            value={skillsInput}
            onChange={setSkillsInput}
            onCommit={(skills) => commit("skills", skills)}
            label={t("profile.skills")}
          />
        </div>
        <EditableField
          label={t("profile.bio")}
          defaultValue={profile.bio}
          onCommit={(v) => commit("bio", v)}
          placeholder={t("profile.bioPlaceholder")}
          multiline
        />
        <EditableField
          label={t("profile.goals")}
          defaultValue={profile.goals}
          onCommit={(v) => commit("goals", v)}
          placeholder={t("profile.goalsPlaceholder")}
          multiline
        />
      </CardContent>
    </Card>
  );
}

interface SkillsFieldProps {
  value: string;
  onChange: (v: string) => void;
  onCommit: (skills: string[]) => void;
  label: string;
}

function SkillsField({ value, onChange, onCommit, label }: SkillsFieldProps) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() =>
          onCommit(
            value.split(",").flatMap((s) => {
              const trimmed = s.trim();
              return trimmed ? [trimmed] : [];
            }),
          )
        }
        placeholder="Revit, AutoCAD"
      />
    </div>
  );
}

function EmployerProfileCard() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: profile } = useQuery({
    queryKey: ["me", "employer"],
    queryFn: () => api.get<EmployerProfile | null>("/api/me/employer"),
  });
  const { data: universities } = useQuery({
    queryKey: ["universities"],
    queryFn: () => api.get<UniversityPublic[]>("/api/universities", false),
  });
  const current = profile ?? EMPTY_EMPLOYER;
  const mutation = useMutation({
    mutationFn: (payload: Partial<EmployerProfile>) =>
      api.put<EmployerProfile>("/api/me/employer", { ...current, ...payload }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["me", "employer"] });
      toast.success(t("profile.saved"));
    },
    onError: () => toast.error(t("profile.error")),
  });
  const commit = (key: keyof EmployerProfile, value: unknown) => {
    if (current[key] === value) return;
    mutation.mutate({ [key]: value } as Partial<EmployerProfile>);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Briefcase className="h-5 w-5" />
          {t("profile.employerTitle")}
        </CardTitle>
        <CardDescription>{t("profile.employerDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <EditableField
            label={t("onboarding.companyName")}
            defaultValue={current.company_name}
            onCommit={(v) => commit("company_name", v)}
          />
          <EditableField
            label={t("onboarding.industry")}
            defaultValue={current.industry}
            onCommit={(v) => commit("industry", v)}
          />
          <EditableField
            label={t("onboarding.website")}
            defaultValue={current.website}
            onCommit={(v) => commit("website", v)}
            placeholder="https://"
          />
          <EditableField
            label={t("onboarding.contactPerson")}
            defaultValue={current.contact_person}
            onCommit={(v) => commit("contact_person", v)}
          />
        </div>
        <EditableField
          label={t("onboarding.description")}
          defaultValue={current.description}
          onCommit={(v) => commit("description", v)}
          multiline
        />
        {universities && (
          <p className="text-xs text-muted-foreground">
            {t("profile.universitiesAvailable", { count: universities.length })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

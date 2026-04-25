import { Briefcase, GraduationCap } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";

type Role = "student" | "employer";

interface RoleSelectorProps {
  value: Role;
  onChange: (role: Role) => void;
}

export function RoleSelector({ value, onChange }: RoleSelectorProps) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 gap-3">
      <RoleCard
        active={value === "student"}
        onClick={() => onChange("student")}
        icon={<GraduationCap className="h-6 w-6" />}
        title={t("auth.roleStudent")}
        hint={t("auth.roleStudentHint")}
      />
      <RoleCard
        active={value === "employer"}
        onClick={() => onChange("employer")}
        icon={<Briefcase className="h-6 w-6" />}
        title={t("auth.roleEmployer")}
        hint={t("auth.roleEmployerHint")}
      />
    </div>
  );
}

interface RoleCardProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  hint: string;
}

function RoleCard({ active, onClick, icon, title, hint }: RoleCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all",
        active
          ? "border-primary bg-primary/5"
          : "border-transparent bg-card hover:bg-accent",
      )}
    >
      <span className={active ? "text-primary" : "text-muted-foreground"}>{icon}</span>
      <span className={cn("text-sm font-semibold", active ? "text-primary" : "text-foreground")}>
        {title}
      </span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </button>
  );
}

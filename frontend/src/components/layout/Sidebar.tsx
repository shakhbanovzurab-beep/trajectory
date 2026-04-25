import { LayoutDashboard, Briefcase, Users, MessagesSquare, Newspaper, ShieldCheck, Settings, UserCircle, type LucideIcon } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";

import Logo from "@/components/layout/Logo";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/api";

interface NavItem {
  to: string;
  icon: LucideIcon;
  labelKey: string;
}

const STUDENT_NAV: NavItem[] = [
  { to: "/student", icon: LayoutDashboard, labelKey: "nav.dashboard" },
  { to: "/student/vacancies", icon: Briefcase, labelKey: "nav.vacancies" },
  { to: "/student/applications", icon: Newspaper, labelKey: "nav.applications" },
  { to: "/student/messages", icon: MessagesSquare, labelKey: "nav.messages" },
  { to: "/student/community", icon: Users, labelKey: "nav.community" },
  { to: "/student/profile", icon: UserCircle, labelKey: "nav.profile" },
];

const EMPLOYER_NAV: NavItem[] = [
  { to: "/employer", icon: LayoutDashboard, labelKey: "nav.dashboard" },
  { to: "/employer/vacancies", icon: Briefcase, labelKey: "nav.vacancies" },
  { to: "/employer/candidates", icon: Users, labelKey: "nav.candidates" },
  { to: "/employer/messages", icon: MessagesSquare, labelKey: "nav.messages" },
  { to: "/employer/profile", icon: UserCircle, labelKey: "nav.profile" },
];

const ADMIN_NAV: NavItem[] = [
  { to: "/admin", icon: LayoutDashboard, labelKey: "nav.dashboard" },
  { to: "/admin/users", icon: Users, labelKey: "nav.candidates" },
  { to: "/admin/moderation", icon: ShieldCheck, labelKey: "nav.community" },
  { to: "/admin/settings", icon: Settings, labelKey: "nav.settings" },
];

function navForRole(role: UserRole | undefined): NavItem[] {
  if (role === "employer") return EMPLOYER_NAV;
  if (role === "admin" || role === "moderator" || role === "superadmin") return ADMIN_NAV;
  return STUDENT_NAV;
}

interface SidebarProps {
  role: UserRole | undefined;
}

export function Sidebar({ role }: SidebarProps) {
  const { t } = useTranslation();
  const items = navForRole(role);
  return (
    <aside className="hidden md:flex md:w-64 md:flex-col md:border-r md:border-border md:bg-sidebar">
      <div className="flex h-14 items-center px-6">
        <Logo size="md" />
      </div>
      <nav className="flex-1 space-y-0.5 px-3 pb-6">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/student" || item.to === "/employer" || item.to === "/admin"}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                )
              }
            >
              <Icon className="h-4 w-4" />
              <span>{t(item.labelKey)}</span>
            </NavLink>
          );
        })}
      </nav>
    </aside>
  );
}

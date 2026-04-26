import {
  Briefcase,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  MessagesSquare,
  Newspaper,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";

import Logo from "@/components/layout/Logo";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/lib/store";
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
];

const EMPLOYER_NAV: NavItem[] = [
  { to: "/employer", icon: LayoutDashboard, labelKey: "nav.dashboard" },
  { to: "/employer/vacancies", icon: Briefcase, labelKey: "nav.vacancies" },
  { to: "/employer/candidates", icon: Users, labelKey: "nav.candidates" },
  { to: "/employer/messages", icon: MessagesSquare, labelKey: "nav.messages" },
  { to: "/employer/community", icon: Users, labelKey: "nav.community" },
];

const ADMIN_NAV: NavItem[] = [
  { to: "/admin", icon: LayoutDashboard, labelKey: "nav.dashboard" },
  { to: "/admin/users", icon: Users, labelKey: "nav.candidates" },
  { to: "/admin/moderation", icon: ShieldCheck, labelKey: "nav.community" },
];

const DASHBOARD_PATHS = new Set(["/student", "/employer", "/admin"]);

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
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);
  const items = navForRole(role);
  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 hidden h-full flex-col border-r border-sidebar-border bg-sidebar transition-all duration-300 lg:flex",
        sidebarOpen ? "w-64" : "w-20",
      )}
    >
      <div className="flex h-16 items-center justify-center border-b border-sidebar-border">
        {sidebarOpen ? <Logo size="md" /> : <Logo size="md" variant="icon" />}
      </div>
      <nav className="flex-1 space-y-2 px-3 py-6">
        {items.map((item) => (
          <SidebarLink
            key={item.to}
            item={item}
            collapsed={!sidebarOpen}
            label={t(item.labelKey)}
            end={DASHBOARD_PATHS.has(item.to)}
          />
        ))}
      </nav>
      <div className="border-t border-sidebar-border p-4">
        <Button
          variant="ghost"
          size="icon"
          className="flex w-full justify-center"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-label={sidebarOpen ? t("nav.collapse") : t("nav.expand")}
        >
          {sidebarOpen ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
        </Button>
      </div>
    </aside>
  );
}

interface SidebarLinkProps {
  item: NavItem;
  collapsed: boolean;
  label: string;
  end: boolean;
}

function SidebarLink({ item, collapsed, label, end }: SidebarLinkProps) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={end}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          "group relative flex items-center rounded-md px-3 py-2 transition-colors",
          isActive
            ? "bg-primary text-primary-foreground"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground",
        )
      }
    >
      <Icon className={cn("h-5 w-5 shrink-0", !collapsed && "mr-3")} />
      {!collapsed && <span className="font-medium">{label}</span>}
    </NavLink>
  );
}

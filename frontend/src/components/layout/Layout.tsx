import { Outlet } from "react-router-dom";

import { Navbar } from "@/components/layout/Navbar";
import { Sidebar } from "@/components/layout/Sidebar";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function Layout() {
  const role = useAppStore((s) => s.user?.role);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Sidebar role={role} />
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col transition-all duration-300",
          sidebarOpen ? "lg:pl-64" : "lg:pl-20",
        )}
      >
        <Navbar />
        <main className="flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

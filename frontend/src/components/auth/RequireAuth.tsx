import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import type { UserPublic, UserRole } from "@/types/api";

interface Props {
  children: ReactNode;
  allow?: UserRole[];
}

export default function RequireAuth({ children, allow }: Props) {
  const accessToken = useAppStore((s) => s.accessToken);
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const location = useLocation();

  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: () => api.get<UserPublic>("/api/auth/me"),
    enabled: !!accessToken,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (meQuery.data) setUser(meQuery.data);
  }, [meQuery.data, setUser]);

  if (!accessToken) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  if (!user && meQuery.isLoading) {
    return <div className="p-8 text-sm text-muted-foreground">Загрузка…</div>;
  }
  if (allow && user && !allow.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

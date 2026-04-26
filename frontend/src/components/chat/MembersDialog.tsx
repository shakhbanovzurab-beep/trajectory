import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { ChannelMember } from "@/types/api";

interface MembersDialogProps {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

const ROLE_BADGE: Record<string, string> = {
  admin: "Admin",
  moderator: "Mod",
  superadmin: "Super",
};

export function MembersDialog({ slug, open, onOpenChange }: MembersDialogProps) {
  const { t } = useTranslation();
  const members = useQuery({
    queryKey: ["channel", slug, "members"],
    queryFn: () => api.get<ChannelMember[]>(`/api/channels/${slug}/members`),
    enabled: open,
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("chat.members")}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-1 overflow-auto">
          {members.isLoading && (
            <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
          )}
          {members.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">{t("chat.noMembers")}</p>
          )}
          {members.data?.map((m) => (
            <div
              key={m.id}
              className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-accent"
            >
              <Avatar className="h-9 w-9">
                <AvatarFallback className="text-xs">{initials(m.full_name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.full_name || "—"}</p>
                {m.username && (
                  <p className="truncate text-xs text-muted-foreground">@{m.username}</p>
                )}
              </div>
              {ROLE_BADGE[m.role] && (
                <Badge variant="secondary" className="text-[10px]">
                  {ROLE_BADGE[m.role]}
                </Badge>
              )}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

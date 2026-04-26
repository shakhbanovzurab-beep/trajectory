import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Trash2, UserMinus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import type { ChannelBan, UserSearchResult } from "@/types/api";

interface BanDialogProps {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BanDialog({ slug, open, onOpenChange }: BanDialogProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("");

  const bans = useQuery({
    queryKey: ["channel", slug, "bans"],
    queryFn: () => api.get<ChannelBan[]>(`/api/channels/${slug}/bans`),
    enabled: open,
  });

  const candidates = useQuery({
    queryKey: ["mention-search", search],
    queryFn: () => api.get<UserSearchResult[]>(`/api/usernames/search?q=${encodeURIComponent(search)}`),
    enabled: open && search.length > 0,
  });

  const banMutation = useMutation({
    mutationFn: (userId: number) =>
      api.post<ChannelBan>(`/api/channels/${slug}/bans`, {
        user_id: userId,
        reason: reason.slice(0, 255),
      }),
    onSuccess: () => {
      toast.success(t("moderation.banned"));
      setSearch("");
      setReason("");
      void qc.invalidateQueries({ queryKey: ["channel", slug, "bans"] });
    },
    onError: (error) => {
      const detail = error instanceof ApiError ? error.detail : t("common.error");
      toast.error(detail);
    },
  });

  const unbanMutation = useMutation({
    mutationFn: (userId: number) =>
      api.delete<void>(`/api/channels/${slug}/bans/${userId}`),
    onSuccess: () => {
      toast.success(t("moderation.unbanned"));
      void qc.invalidateQueries({ queryKey: ["channel", slug, "bans"] });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("moderation.title")}</DialogTitle>
          <DialogDescription>{t("moderation.description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("moderation.searchPlaceholder")}
          />
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("moderation.reasonPlaceholder")}
          />
          {candidates.data && candidates.data.length > 0 && (
            <ul className="max-h-40 overflow-auto rounded border border-border">
              {candidates.data.map((user) => (
                <li key={user.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span>
                    <span className="font-medium">@{user.username}</span>{" "}
                    <span className="text-xs text-muted-foreground">{user.full_name}</span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => banMutation.mutate(user.id)}
                    disabled={banMutation.isPending}
                  >
                    <UserMinus className="mr-1 h-3 w-3" />
                    {t("moderation.ban")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-border pt-3">
            <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
              {t("moderation.activeList")}
            </p>
            {bans.isLoading && (
              <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
            )}
            {bans.data && bans.data.length === 0 && (
              <p className="text-sm text-muted-foreground">{t("moderation.empty")}</p>
            )}
            <ul className="space-y-2">
              {bans.data?.map((ban) => (
                <li
                  key={ban.id}
                  className="flex items-center justify-between gap-2 rounded border border-border px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium">user #{ban.user_id}</p>
                    {ban.reason && (
                      <p className="text-xs text-muted-foreground">{ban.reason}</p>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => unbanMutation.mutate(ban.user_id)}
                    disabled={unbanMutation.isPending}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

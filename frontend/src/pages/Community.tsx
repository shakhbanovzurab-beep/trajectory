import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { BellOff, Lock, Megaphone, MoreVertical, Send, ShieldAlert, Users, Volume2 } from "lucide-react";
import { toast } from "sonner";

import { BanDialog } from "@/components/chat/BanDialog";
import { ChannelIcon } from "@/components/chat/ChannelIcon";
import { EmojiPicker } from "@/components/chat/EmojiPicker";
import { MembersDialog } from "@/components/chat/MembersDialog";
import { MentionInput } from "@/components/chat/MentionInput";
import { MessageActions } from "@/components/chat/MessageActions";
import { MessageBody } from "@/components/chat/MessageBody";
import { Reactions } from "@/components/chat/Reactions";
import { QuotedSnippet, ReplyPill } from "@/components/chat/ReplyPill";
import { FileCard, VacancyCard, decodeFile, decodeVacancy } from "@/components/chat/VacancyCard";
import { groupByDay } from "@/components/chat/dayGroups";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useWebSocket, type WsEvent } from "@/hooks/useWebSocket";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/store";
import type { Channel, ChannelMessage } from "@/types/api";

const CHANNELS_KEY = ["community", "channels"];
const MOD_ROLES = new Set(["admin", "moderator", "superadmin"]);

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

function formatTime(value: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatMembers(
  count: number,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  return t("community.membersCount", { count });
}

export default function Community() {
  const { t } = useTranslation();
  const me = useAppStore((s) => s.user);
  const meId = me?.id ?? 0;
  const meRole = me?.role ?? "";
  const [params, setParams] = useSearchParams();
  const activeSlug = params.get("ch");
  const qc = useQueryClient();

  const channels = useQuery({
    queryKey: CHANNELS_KEY,
    queryFn: () => api.get<Channel[]>("/api/channels"),
  });

  const handleEvent = useCallback(
    (event: WsEvent) => {
      if (
        event.type === "channel.message" ||
        event.type === "channel.reaction" ||
        event.type === "channel.deleted"
      ) {
        const slug = event.channel_slug as string | undefined;
        void qc.invalidateQueries({ queryKey: CHANNELS_KEY });
        if (slug) {
          void qc.invalidateQueries({ queryKey: ["community", "messages", slug] });
        }
      }
    },
    [qc],
  );
  useWebSocket(handleEvent);

  return (
    <section className="grid h-[calc(100vh-64px)] grid-cols-[360px_1fr] bg-background">
      <ChannelsPane
        channels={channels.data}
        loading={channels.isLoading}
        activeSlug={activeSlug}
        onSelect={(slug) => setParams({ ch: slug })}
      />
      {activeSlug ? (
        <ChannelView
          slug={activeSlug}
          channel={channels.data?.find((c) => c.slug === activeSlug)}
          meId={meId}
          meRole={meRole}
        />
      ) : (
        <div className="grid place-items-center">
          <p className="text-sm text-muted-foreground">{t("community.selectChannel")}</p>
        </div>
      )}
    </section>
  );
}

interface ChannelsPaneProps {
  channels: Channel[] | undefined;
  loading: boolean;
  activeSlug: string | null;
  onSelect: (slug: string) => void;
}

function ChannelsPane({ channels, loading, activeSlug, onSelect }: ChannelsPaneProps) {
  const { t } = useTranslation();
  return (
    <aside className="flex flex-col border-r border-sidebar-border bg-background">
      <div className="border-b border-border px-6 py-5">
        <h1 className="text-2xl font-semibold leading-tight">{t("community.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("community.subtitle")}</p>
      </div>
      <div className="flex-1 overflow-auto">
        {loading && (
          <p className="px-6 py-4 text-sm text-muted-foreground">{t("common.loading")}</p>
        )}
        {channels && channels.length === 0 && !loading && (
          <p className="px-6 py-4 text-sm text-muted-foreground">{t("community.empty")}</p>
        )}
        <ul>
          {(channels ?? []).map((channel) => (
            <ChannelItem
              key={channel.id}
              channel={channel}
              active={activeSlug === channel.slug}
              onSelect={() => onSelect(channel.slug)}
            />
          ))}
        </ul>
      </div>
    </aside>
  );
}

interface ChannelItemProps {
  channel: Channel;
  active: boolean;
  onSelect: () => void;
}

function ChannelItem({ channel, active, onSelect }: ChannelItemProps) {
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/40",
          active && "bg-accent",
        )}
      >
        <span
          className={cn(
            "grid h-12 w-12 shrink-0 place-items-center rounded-lg transition-colors",
            active
              ? "bg-foreground text-background"
              : "bg-secondary text-secondary-foreground",
          )}
        >
          <ChannelIcon icon={channel.icon} className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-sm font-semibold">{channel.name}</span>
              {channel.admin_only && <Lock className="h-3 w-3 shrink-0 text-muted-foreground" />}
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {formatTime(channel.last_message_at)}
            </span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span className="truncate text-xs text-muted-foreground">
              {channel.last_message_preview || channel.description || "—"}
            </span>
            {channel.unread_count > 0 && !channel.muted && (
              <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                {channel.unread_count}
              </span>
            )}
            {channel.muted && <BellOff className="h-3 w-3 shrink-0 text-muted-foreground" />}
          </span>
        </span>
      </button>
    </li>
  );
}

interface ChannelViewProps {
  slug: string;
  channel: Channel | undefined;
  meId: number;
  meRole: string;
}

interface ChannelViewState {
  draft: string;
  banOpen: boolean;
  membersOpen: boolean;
  replyTo: ChannelMessage | null;
}

function ChannelView({ slug, channel, meId, meRole }: ChannelViewProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const messagesKey = useMemo(() => ["community", "messages", slug], [slug]);
  const [state, setState] = useState<ChannelViewState>({
    draft: "",
    banOpen: false,
    membersOpen: false,
    replyTo: null,
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const isModerator = MOD_ROLES.has(meRole);
  const update = (patch: Partial<ChannelViewState>) =>
    setState((prev) => ({ ...prev, ...patch }));

  const messages = useQuery({
    queryKey: messagesKey,
    queryFn: () => api.get<ChannelMessage[]>(`/api/channels/${slug}/messages`),
  });

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.data]);

  useEffect(() => {
    const last = messages.data?.[messages.data.length - 1];
    if (!last) return;
    void api
      .post(`/api/channels/${slug}/read`, { last_read_message_id: last.id })
      .then(() => qc.invalidateQueries({ queryKey: CHANNELS_KEY }));
  }, [messages.data, slug, qc]);

  const send = useMutation({
    mutationFn: (vars: { body: string; reply_to_id: number | null }) =>
      api.post<ChannelMessage>(`/api/channels/${slug}/messages`, vars),
    onSuccess: () => {
      update({ draft: "", replyTo: null });
      void qc.invalidateQueries({ queryKey: messagesKey });
    },
    onError: () => toast.error(t("common.error")),
  });

  const react = useMutation({
    mutationFn: (vars: { messageId: number; emoji: string }) =>
      api.post<void>(`/api/channels/messages/${vars.messageId}/react`, {
        emoji: vars.emoji,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: messagesKey });
    },
  });

  const remove = useMutation({
    mutationFn: (messageId: number) =>
      api.delete<void>(`/api/channels/messages/${messageId}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: messagesKey });
    },
    onError: () => toast.error(t("common.error")),
  });

  const toggleMute = useMutation({
    mutationFn: () => api.post<{ muted: boolean }>(`/api/channels/${slug}/mute`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CHANNELS_KEY });
    },
  });

  function submit() {
    const body = state.draft.trim();
    if (!body) return;
    send.mutate({ body, reply_to_id: state.replyTo?.id ?? null });
  }

  function handleCopy(body: string) {
    void navigator.clipboard.writeText(body);
    toast.success(t("chat.copied"));
  }

  const messageById = useMemo(() => {
    const out = new Map<number, ChannelMessage>();
    for (const m of messages.data ?? []) out.set(m.id, m);
    return out;
  }, [messages.data]);

  const canPost = channel ? !channel.admin_only || isModerator : false;
  const groups = groupByDay(messages.data ?? []);

  return (
    <div className="flex h-full flex-col bg-muted/30">
      <ChannelHeader
        channel={channel}
        slug={slug}
        isModerator={isModerator}
        onOpenBan={() => update({ banOpen: true })}
        onOpenMembers={() => update({ membersOpen: true })}
        onToggleMute={() => toggleMute.mutate()}
      />
      <div ref={scrollRef} className="flex-1 space-y-6 overflow-auto px-6 py-6">
        {groups.map((group) => (
          <div key={group.date} className="space-y-3">
            <div className="flex justify-center">
              <span className="rounded-full bg-background px-3 py-1 text-[11px] text-muted-foreground shadow-sm">
                {group.label}
              </span>
            </div>
            {group.items.map((msg) => (
              <ChannelMessageRow
                key={msg.id}
                msg={msg}
                meId={meId}
                isModerator={isModerator}
                parent={msg.reply_to_id ? messageById.get(msg.reply_to_id) : undefined}
                onReply={() => update({ replyTo: msg })}
                onCopy={() => handleCopy(msg.body)}
                onDelete={() => remove.mutate(msg.id)}
                onReact={(emoji) => react.mutate({ messageId: msg.id, emoji })}
              />
            ))}
          </div>
        ))}
      </div>
      {canPost && (
        <ChannelComposer
          draft={state.draft}
          replyTo={state.replyTo}
          channelName={channel?.name || ""}
          disabled={send.isPending}
          onChange={(draft) => update({ draft })}
          onSubmit={submit}
          onAddEmoji={(e) => update({ draft: state.draft + e })}
          onCancelReply={() => update({ replyTo: null })}
        />
      )}
      {!canPost && channel?.admin_only && (
        <div className="flex items-center justify-center gap-2 border-t border-border bg-background px-6 py-4 text-xs text-muted-foreground">
          <Megaphone className="h-3.5 w-3.5" />
          {t("chat.announcementsOnly")}
        </div>
      )}
      <BanDialog
        slug={slug}
        open={state.banOpen}
        onOpenChange={(open) => update({ banOpen: open })}
      />
      <MembersDialog
        slug={slug}
        open={state.membersOpen}
        onOpenChange={(open) => update({ membersOpen: open })}
      />
    </div>
  );
}

interface ChannelHeaderProps {
  channel: Channel | undefined;
  slug: string;
  isModerator: boolean;
  onOpenBan: () => void;
  onOpenMembers: () => void;
  onToggleMute: () => void;
}

function ChannelHeader({
  channel,
  slug,
  isModerator,
  onOpenBan,
  onOpenMembers,
  onToggleMute,
}: ChannelHeaderProps) {
  const { t } = useTranslation();
  return (
    <header className="flex items-center justify-between gap-3 border-b border-border bg-background px-6 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
          <ChannelIcon icon={channel?.icon ?? "hash"} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-base font-semibold">{channel?.name || slug}</p>
            {channel?.admin_only && <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
          </div>
          <button
            type="button"
            onClick={onOpenMembers}
            className="truncate text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            {channel ? formatMembers(channel.members_count, t) : ""}
          </button>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onOpenMembers}
          title={t("chat.members")}
        >
          <Users className="h-4 w-4" />
        </Button>
        {isModerator && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onOpenBan}
            title={t("moderation.title")}
          >
            <ShieldAlert className="h-4 w-4" />
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onToggleMute}
          title={channel?.muted ? t("community.unmute") : t("community.mute")}
        >
          {channel?.muted ? <Volume2 className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
        </Button>
        <Button type="button" variant="ghost" size="icon" title={t("common.more")}>
          <MoreVertical className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );
}

interface ChannelRowProps {
  msg: ChannelMessage;
  meId: number;
  isModerator: boolean;
  parent: ChannelMessage | undefined;
  onReply: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onReact: (emoji: string) => void;
}

const MOD_ROLE_BADGE: Record<string, { label: string; tone: string }> = {
  admin: { label: "chat.adminBadge", tone: "bg-primary/15 text-primary" },
  superadmin: { label: "chat.adminBadge", tone: "bg-primary/15 text-primary" },
  moderator: { label: "chat.modBadge", tone: "bg-secondary text-secondary-foreground" },
};

function ChannelMessageRow({
  msg,
  meId,
  isModerator,
  parent,
  onReply,
  onCopy,
  onDelete,
  onReact,
}: ChannelRowProps) {
  const { t } = useTranslation();
  const senderName = msg.sender_name || msg.sender_username || "—";
  const isDeleted = !!msg.deleted_at;
  const canDelete = !isDeleted && (msg.sender_id === meId || isModerator);
  const roleBadge = MOD_ROLE_BADGE[msg.sender_role];
  const vacancy = isDeleted ? null : decodeVacancy(msg.body);
  const file = isDeleted ? null : decodeFile(msg.body);
  const showBubble = !vacancy && !file;
  return (
    <div className="group flex gap-3">
      <Avatar className="h-9 w-9 shrink-0">
        <AvatarFallback className="text-xs">{initials(senderName)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{senderName}</span>
          {roleBadge && (
            <Badge className={cn("h-4 px-1.5 text-[9px] uppercase", roleBadge.tone)} variant="secondary">
              {t(roleBadge.label)}
            </Badge>
          )}
          <span className="text-[10px] text-muted-foreground">{formatTime(msg.created_at)}</span>
          <MessageActions
            canDelete={canDelete}
            onReply={onReply}
            onCopy={onCopy}
            onDelete={onDelete}
            onReact={onReact}
          />
        </div>
        {parent && (
          <div className="mt-1 inline-block max-w-[80%] rounded-2xl rounded-tl-md bg-background px-3 py-2 shadow-sm">
            <QuotedSnippet
              authorName={parent.sender_name || parent.sender_username || "—"}
              preview={parent.body}
            />
          </div>
        )}
        {isDeleted && (
          <div className="mt-1 inline-block rounded-2xl rounded-tl-md bg-background px-3 py-2 shadow-sm">
            <p className="text-xs italic text-muted-foreground">
              {t("chat.deletedMessage")}
            </p>
          </div>
        )}
        {vacancy && <VacancyCard data={vacancy} />}
        {file && <FileCard data={file} />}
        {showBubble && !isDeleted && (
          <div className="mt-1 inline-block max-w-[80%] rounded-2xl rounded-tl-md bg-background px-3 py-2 shadow-sm">
            <MessageBody
              body={msg.body}
              className="text-sm text-foreground"
              mentionMe={msg.mentions?.includes(meId)}
            />
          </div>
        )}
        {!isDeleted && <Reactions reactions={msg.reactions} onToggle={onReact} />}
      </div>
    </div>
  );
}

interface ChannelComposerProps {
  draft: string;
  replyTo: ChannelMessage | null;
  channelName: string;
  disabled: boolean;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onAddEmoji: (emoji: string) => void;
  onCancelReply: () => void;
}

function ChannelComposer({
  draft,
  replyTo,
  channelName,
  disabled,
  onChange,
  onSubmit,
  onAddEmoji,
  onCancelReply,
}: ChannelComposerProps) {
  const { t } = useTranslation();
  const replyAuthor = replyTo
    ? replyTo.sender_name || replyTo.sender_username || "—"
    : "";
  return (
    <div className="space-y-2 border-t border-border bg-background px-6 py-3">
      {replyTo && (
        <ReplyPill
          authorName={replyAuthor}
          preview={replyTo.body}
          onCancel={onCancelReply}
        />
      )}
      <div className="flex items-center gap-2">
        <EmojiPicker onPick={onAddEmoji} disabled={disabled} />
        <MentionInput
          value={draft}
          onChange={onChange}
          placeholder={t("community.placeholder", { name: channelName })}
          disabled={disabled}
          onSubmit={onSubmit}
        />
        <Button
          type="button"
          size="icon"
          onClick={onSubmit}
          disabled={disabled || !draft.trim()}
        >
          <Send className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { MessageCircle, Scale, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { EmojiPicker } from "@/components/chat/EmojiPicker";
import { MentionInput } from "@/components/chat/MentionInput";
import { MessageActions } from "@/components/chat/MessageActions";
import { MessageBody } from "@/components/chat/MessageBody";
import { Reactions } from "@/components/chat/Reactions";
import { QuotedSnippet, ReplyPill } from "@/components/chat/ReplyPill";
import { groupByDay } from "@/components/chat/dayGroups";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useWebSocket, type WsEvent } from "@/hooks/useWebSocket";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/store";
import type { DirectMessage, DirectThread } from "@/types/api";

const THREADS_KEY = ["me", "threads"];
const NEURO_THREAD_ID = -1;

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

function formatTime(value: string | null | undefined): string {
  if (!value) return "";
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function threadDisplay(thread: DirectThread): string {
  return thread.peer_name || thread.peer_username || "—";
}

export default function Messages() {
  const { t } = useTranslation();
  const me = useAppStore((s) => s.user);
  const [params, setParams] = useSearchParams();
  const activeThreadId = Number(params.get("thread")) || null;
  const qc = useQueryClient();

  const threads = useQuery({
    queryKey: THREADS_KEY,
    queryFn: () => api.get<DirectThread[]>("/api/threads"),
  });

  const handleEvent = useCallback(
    (event: WsEvent) => {
      if (
        event.type === "dm.message" ||
        event.type === "dm.reaction" ||
        event.type === "dm.deleted"
      ) {
        const threadId = event.thread_id as number | undefined;
        void qc.invalidateQueries({ queryKey: THREADS_KEY });
        if (threadId) {
          void qc.invalidateQueries({ queryKey: ["thread", threadId, "messages"] });
        }
      }
    },
    [qc],
  );
  useWebSocket(handleEvent);

  useEffect(() => {
    if (activeThreadId === null && !params.has("thread")) {
      setParams({ thread: String(NEURO_THREAD_ID) }, { replace: true });
    }
  }, [activeThreadId, params, setParams]);

  const isNeuro = activeThreadId === NEURO_THREAD_ID;

  return (
    <section className="grid h-[calc(100vh-64px)] grid-cols-[360px_1fr] bg-background">
      <ThreadsPane
        threads={threads.data}
        loading={threads.isLoading}
        activeThreadId={activeThreadId}
        onSelect={(id) => setParams({ thread: String(id) })}
      />
      {isNeuro ? (
        <NeuroLawyerStub />
      ) : activeThreadId ? (
        <ThreadView
          threadId={activeThreadId}
          peer={threads.data?.find((x) => x.id === activeThreadId)}
          meId={me?.id ?? 0}
        />
      ) : (
        <div className="grid place-items-center">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <MessageCircle className="h-12 w-12 opacity-40" />
            <p className="text-sm">{t("messages.selectThread")}</p>
          </div>
        </div>
      )}
    </section>
  );
}

interface ThreadsPaneProps {
  threads: DirectThread[] | undefined;
  loading: boolean;
  activeThreadId: number | null;
  onSelect: (id: number) => void;
}

function ThreadsPane({ threads, loading, activeThreadId, onSelect }: ThreadsPaneProps) {
  const { t } = useTranslation();
  return (
    <aside className="flex flex-col border-r border-sidebar-border bg-background">
      <div className="border-b border-border px-6 py-5">
        <h1 className="text-2xl font-semibold leading-tight">{t("messages.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("messages.subtitle")}</p>
      </div>
      <div className="flex-1 overflow-auto">
        <NeuroItem
          active={activeThreadId === NEURO_THREAD_ID}
          onSelect={() => onSelect(NEURO_THREAD_ID)}
        />
        {loading && (
          <p className="px-6 py-4 text-sm text-muted-foreground">{t("common.loading")}</p>
        )}
        <ul>
          {(threads ?? []).map((thread) => (
            <ThreadItem
              key={thread.id}
              thread={thread}
              active={activeThreadId === thread.id}
              onSelect={() => onSelect(thread.id)}
            />
          ))}
        </ul>
      </div>
    </aside>
  );
}

function NeuroItem({ active, onSelect }: { active: boolean; onSelect: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-3 border-b border-border px-4 py-3 text-left transition-colors hover:bg-accent/40",
        active && "bg-purple-600/15",
      )}
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-purple-600 text-white">
        <Scale className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold">{t("neuroLawyer.name")}</span>
          <span className="rounded bg-purple-600/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-purple-500">
            AI
          </span>
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {t("neuroLawyer.tagline")}
        </span>
      </span>
    </button>
  );
}

interface ThreadItemProps {
  thread: DirectThread;
  active: boolean;
  onSelect: () => void;
}

function ThreadItem({ thread, active, onSelect }: ThreadItemProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/40",
        active && "bg-accent",
      )}
    >
      <Avatar className="h-12 w-12 shrink-0">
        <AvatarFallback>{initials(threadDisplay(thread))}</AvatarFallback>
      </Avatar>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold">{threadDisplay(thread)}</span>
          <span className="shrink-0 text-[11px] text-muted-foreground">
            {formatTime(thread.last_message_at)}
          </span>
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-2">
          <span className="truncate text-xs text-muted-foreground">
            {thread.peer_username ? `@${thread.peer_username}` : ""}
          </span>
          {thread.unread_count > 0 && (
            <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
              {thread.unread_count}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

interface NeuroMsg {
  id: number;
  role: "user" | "bot";
  body: string;
  at: string;
}

function NeuroLawyerStub() {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<NeuroMsg[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  function submit() {
    const text = draft.trim();
    if (!text) return;
    const now = new Date().toISOString();
    const user: NeuroMsg = { id: Date.now(), role: "user", body: text, at: now };
    const bot: NeuroMsg = {
      id: Date.now() + 1,
      role: "bot",
      body: t("neuroLawyer.coming"),
      at: now,
    };
    setMessages((prev) => [...prev, user, bot]);
    setDraft("");
  }

  return (
    <div className="flex h-full flex-col bg-muted/30">
      <header className="flex items-center gap-3 border-b border-border bg-background px-6 py-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-purple-600 text-white">
          <Scale className="h-5 w-5" />
        </span>
        <div>
          <p className="text-base font-semibold">{t("neuroLawyer.name")}</p>
          <p className="text-xs text-muted-foreground">{t("neuroLawyer.tagline")}</p>
        </div>
      </header>
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-auto px-6 py-6">
        {messages.length === 0 && (
          <div className="grid h-full place-items-center">
            <div className="max-w-md text-center">
              <Sparkles className="mx-auto mb-3 h-10 w-10 text-purple-500" />
              <h2 className="mb-2 text-lg font-semibold">{t("neuroLawyer.heading")}</h2>
              <p className="text-sm text-muted-foreground">{t("neuroLawyer.body")}</p>
            </div>
          </div>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}
          >
            <div
              className={cn(
                "max-w-[70%] rounded-2xl px-3 py-2 text-sm shadow-sm",
                m.role === "user"
                  ? "rounded-br-md bg-primary text-primary-foreground"
                  : "rounded-bl-md bg-background text-foreground",
              )}
            >
              <p>{m.body}</p>
              <p
                className={cn(
                  "mt-1 text-[10px]",
                  m.role === "user" ? "text-primary-foreground/70" : "text-muted-foreground",
                )}
              >
                {formatTime(m.at)}
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-border bg-background px-6 py-3">
        <div className="flex items-center gap-2">
          <MentionInput
            value={draft}
            onChange={setDraft}
            placeholder={t("messages.placeholder")}
            disabled={false}
            onSubmit={submit}
          />
          <Button
            type="button"
            size="icon"
            onClick={submit}
            disabled={!draft.trim()}
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

interface ThreadViewProps {
  threadId: number;
  peer: DirectThread | undefined;
  meId: number;
}

function ThreadView({ threadId, peer, meId }: ThreadViewProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const messagesKey = useMemo(() => ["thread", threadId, "messages"], [threadId]);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<DirectMessage | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const messages = useQuery({
    queryKey: messagesKey,
    queryFn: () => api.get<DirectMessage[]>(`/api/threads/${threadId}/messages`),
  });

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.data]);

  const send = useMutation({
    mutationFn: (vars: { body: string; reply_to_id: number | null }) =>
      api.post<DirectMessage>(`/api/threads/${threadId}/messages`, vars),
    onSuccess: () => {
      setDraft("");
      setReplyTo(null);
      void qc.invalidateQueries({ queryKey: messagesKey });
      void qc.invalidateQueries({ queryKey: THREADS_KEY });
    },
    onError: () => toast.error(t("common.error")),
  });

  const react = useMutation({
    mutationFn: (vars: { messageId: number; emoji: string }) =>
      api.post<void>(`/api/threads/messages/${vars.messageId}/react`, {
        emoji: vars.emoji,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: messagesKey });
    },
  });

  const remove = useMutation({
    mutationFn: (messageId: number) =>
      api.delete<void>(`/api/threads/messages/${messageId}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: messagesKey });
    },
    onError: () => toast.error(t("common.error")),
  });

  const messageById = useMemo(() => {
    const out = new Map<number, DirectMessage>();
    for (const m of messages.data ?? []) out.set(m.id, m);
    return out;
  }, [messages.data]);

  function submit() {
    const body = draft.trim();
    if (!body) return;
    send.mutate({ body, reply_to_id: replyTo?.id ?? null });
  }

  function handleCopy(body: string) {
    void navigator.clipboard.writeText(body);
    toast.success(t("chat.copied"));
  }

  const groups = groupByDay(messages.data ?? []);

  return (
    <div className="flex h-full flex-col bg-muted/30">
      <header className="flex items-center gap-3 border-b border-border bg-background px-6 py-4">
        <Avatar className="h-11 w-11">
          <AvatarFallback>{initials(peer?.peer_name || "?")}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{peer?.peer_name || "—"}</p>
          {peer?.peer_username && (
            <p className="truncate text-xs text-muted-foreground">@{peer.peer_username}</p>
          )}
        </div>
      </header>
      <div ref={scrollRef} className="flex-1 space-y-6 overflow-auto px-6 py-6">
        {groups.map((group) => (
          <div key={group.date} className="space-y-2">
            <div className="flex justify-center">
              <span className="rounded-full bg-background px-3 py-1 text-[11px] text-muted-foreground shadow-sm">
                {group.label}
              </span>
            </div>
            {group.items.map((msg) => (
              <DmMessageRow
                key={msg.id}
                msg={msg}
                meId={meId}
                parentBody={msg.reply_to_id ? messageById.get(msg.reply_to_id)?.body ?? "" : ""}
                parentAuthor={
                  msg.reply_to_id
                    ? messageById.get(msg.reply_to_id)?.sender_id === meId
                      ? "Вы"
                      : peer?.peer_name || ""
                    : ""
                }
                onReply={() => setReplyTo(msg)}
                onCopy={() => handleCopy(msg.body)}
                onDelete={() => remove.mutate(msg.id)}
                onReact={(emoji) => react.mutate({ messageId: msg.id, emoji })}
              />
            ))}
          </div>
        ))}
      </div>
      <ComposerArea
        draft={draft}
        onChange={setDraft}
        onSubmit={submit}
        onAddEmoji={(e) => setDraft((prev) => prev + e)}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        replyAuthor={peer?.peer_name || "—"}
        meId={meId}
        disabled={send.isPending}
      />
    </div>
  );
}

interface DmRowProps {
  msg: DirectMessage;
  meId: number;
  parentBody: string;
  parentAuthor: string;
  onReply: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onReact: (emoji: string) => void;
}

function DmMessageRow({
  msg,
  meId,
  parentBody,
  parentAuthor,
  onReply,
  onCopy,
  onDelete,
  onReact,
}: DmRowProps) {
  const { t } = useTranslation();
  const own = msg.sender_id === meId;
  const isDeleted = !!msg.deleted_at;
  return (
    <div className={cn("group flex items-end gap-2", own ? "justify-end" : "justify-start")}>
      {!own && (
        <MessageActions
          canDelete={false}
          onReply={onReply}
          onCopy={onCopy}
          onDelete={onDelete}
          onReact={onReact}
        />
      )}
      <div
        className={cn(
          "max-w-[70%] rounded-2xl px-3 py-2 text-sm shadow-sm",
          own
            ? "rounded-br-md bg-primary text-primary-foreground"
            : "rounded-bl-md bg-background text-foreground",
        )}
      >
        {msg.reply_to_id && parentBody && (
          <QuotedSnippet authorName={parentAuthor} preview={parentBody} />
        )}
        {isDeleted ? (
          <p className="text-xs italic opacity-70">{t("chat.deletedMessage")}</p>
        ) : (
          <MessageBody body={msg.body} mentionMe={msg.mentions?.includes(meId)} />
        )}
        <p
          className={cn(
            "mt-1 text-[10px]",
            own ? "text-primary-foreground/70" : "text-muted-foreground",
          )}
        >
          {formatTime(msg.created_at)}
        </p>
        {!isDeleted && <Reactions reactions={msg.reactions} onToggle={onReact} />}
      </div>
      {own && (
        <MessageActions
          canDelete={!isDeleted}
          onReply={onReply}
          onCopy={onCopy}
          onDelete={onDelete}
          onReact={onReact}
        />
      )}
    </div>
  );
}

interface ComposerProps {
  draft: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onAddEmoji: (emoji: string) => void;
  replyTo: DirectMessage | null;
  onCancelReply: () => void;
  replyAuthor: string;
  meId: number;
  disabled: boolean;
}

function ComposerArea({
  draft,
  onChange,
  onSubmit,
  onAddEmoji,
  replyTo,
  onCancelReply,
  replyAuthor,
  meId,
  disabled,
}: ComposerProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2 border-t border-border bg-background px-6 py-3">
      {replyTo && (
        <ReplyPill
          authorName={replyTo.sender_id === meId ? "Вы" : replyAuthor}
          preview={replyTo.body}
          onCancel={onCancelReply}
        />
      )}
      <div className="flex items-center gap-2">
        <EmojiPicker onPick={onAddEmoji} disabled={disabled} />
        <MentionInput
          value={draft}
          onChange={onChange}
          placeholder={t("messages.placeholder")}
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

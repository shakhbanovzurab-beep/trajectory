import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Briefcase,
  Hash,
  MessageCircle,
  Search,
  Users,
  Zap,
} from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { api } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type {
  GlobalSearchResults,
  SearchChannel,
  SearchChannelMessage,
  SearchDmMessage,
  SearchMessage,
  SearchPerson,
  SearchSkill,
  SearchVacancy,
  UserRole,
} from "@/types/api";

const DEBOUNCE_MS = 300;
const MIN_CHARS = 2;

function rolePrefix(role: UserRole | undefined): "/student" | "/employer" {
  return role === "employer" ? "/employer" : "/student";
}

function vacancyPath(role: UserRole | undefined, id: number): string {
  return role === "employer"
    ? `/employer/vacancies/${id}/edit`
    : `/student/vacancies/${id}`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

interface NavAction {
  run: () => Promise<void> | void;
}

function buildActions(
  results: GlobalSearchResults,
  role: UserRole | undefined,
  navigate: (to: string) => void,
): NavAction[] {
  const prefix = rolePrefix(role);
  const actions: NavAction[] = [];
  results.vacancies.forEach((v) =>
    actions.push({ run: () => navigate(vacancyPath(role, v.id)) }),
  );
  results.skills.forEach((s) =>
    actions.push({
      run: () => navigate(`${prefix}/vacancies?q=${encodeURIComponent(s.name)}`),
    }),
  );
  results.people.forEach((p) =>
    actions.push({
      run: async () => {
        const thread = await api.post<{ id: number }>("/api/threads", {
          peer_id: p.id,
        });
        navigate(`${prefix}/messages?thread=${thread.id}`);
      },
    }),
  );
  results.channels.forEach((c) =>
    actions.push({ run: () => navigate(`${prefix}/community?ch=${c.slug}`) }),
  );
  results.messages.forEach((m) =>
    actions.push({
      run: () =>
        navigate(
          m.type === "channel"
            ? `${prefix}/community?ch=${m.channel_slug}`
            : `${prefix}/messages?thread=${m.thread_id}`,
        ),
    }),
  );
  return actions;
}

interface SearchState {
  query: string;
  results: GlobalSearchResults | null;
  loading: boolean;
  open: boolean;
  selectedIdx: number;
}

type Action =
  | { kind: "input"; raw: string }
  | { kind: "loaded"; results: GlobalSearchResults }
  | { kind: "loadError" }
  | { kind: "open" }
  | { kind: "close" }
  | { kind: "select"; idx: number }
  | { kind: "reset" };

const INITIAL: SearchState = {
  query: "",
  results: null,
  loading: false,
  open: false,
  selectedIdx: -1,
};

function reducer(s: SearchState, a: Action): SearchState {
  switch (a.kind) {
    case "input":
      if (a.raw.length < MIN_CHARS)
        return { query: a.raw, results: null, loading: false, open: false, selectedIdx: -1 };
      return { ...s, query: a.raw, loading: true, open: true, selectedIdx: -1 };
    case "loaded":
      return { ...s, results: a.results, loading: false };
    case "loadError":
      return { ...s, loading: false };
    case "open":
      return { ...s, open: true };
    case "close":
      return { ...s, open: false };
    case "select":
      return { ...s, selectedIdx: a.idx };
    case "reset":
      return INITIAL;
  }
}

function useDebouncedSearch(query: string, dispatch: React.Dispatch<Action>) {
  useEffect(() => {
    if (query.length < MIN_CHARS) return;
    const ctrl = new AbortController();
    const handle = setTimeout(() => {
      api
        .get<GlobalSearchResults>(`/api/search?q=${encodeURIComponent(query)}`)
        .then((r) => {
          if (!ctrl.signal.aborted) dispatch({ kind: "loaded", results: r });
        })
        .catch(() => {
          if (!ctrl.signal.aborted) dispatch({ kind: "loadError" });
        });
    }, DEBOUNCE_MS);
    return () => {
      ctrl.abort();
      clearTimeout(handle);
    };
  }, [query, dispatch]);
}

function useClickOutside(
  refs: Array<React.RefObject<HTMLElement | null>>,
  enabled: boolean,
  onOutside: () => void,
) {
  useEffect(() => {
    if (!enabled) return;
    const handler = (e: MouseEvent) => {
      const t = e.target as Node;
      const inside = refs.some((r) => r.current?.contains(t));
      if (!inside) onOutside();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [enabled, onOutside, refs]);
}

interface SectionProps {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  borderTop?: boolean;
}

function Section({ icon, title, children, borderTop }: SectionProps) {
  return (
    <div>
      <div
        className={cn(
          "flex items-center gap-1.5 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground",
          borderTop && "border-t border-border",
        )}
      >
        {icon}
        {title}
      </div>
      {children}
    </div>
  );
}

interface RowProps {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}

function Row({ active, onClick, children }: RowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-accent",
        active && "bg-accent",
      )}
    >
      {children}
    </button>
  );
}

interface VacancyRowProps {
  v: SearchVacancy;
  active: boolean;
  onClick: () => void;
}

function VacancyRow({ v, active, onClick }: VacancyRowProps) {
  return (
    <Row active={active} onClick={onClick}>
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-500">
        <Briefcase className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{v.title}</p>
        {v.company && (
          <p className="truncate text-xs text-muted-foreground">{v.company}</p>
        )}
      </div>
    </Row>
  );
}

interface PersonRowProps {
  p: SearchPerson;
  active: boolean;
  onClick: () => void;
}

function PersonRow({ p, active, onClick }: PersonRowProps) {
  return (
    <Row active={active} onClick={onClick}>
      <Avatar className="h-8 w-8">
        {p.avatar_url && <AvatarImage src={p.avatar_url} />}
        <AvatarFallback className="text-[10px]">{initials(p.name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium">{p.name}</p>
          {p.username && (
            <span className="shrink-0 text-xs text-muted-foreground">
              @{p.username}
            </span>
          )}
        </div>
      </div>
    </Row>
  );
}

interface ChannelRowProps {
  c: SearchChannel;
  active: boolean;
  onClick: () => void;
}

function ChannelRow({ c, active, onClick }: ChannelRowProps) {
  return (
    <Row active={active} onClick={onClick}>
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
        <Hash className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{c.name}</p>
        {c.description && (
          <p className="truncate text-xs text-muted-foreground">{c.description}</p>
        )}
      </div>
    </Row>
  );
}

interface MessageRowProps {
  m: SearchMessage;
  active: boolean;
  onClick: () => void;
}

function MessageRow({ m, active, onClick }: MessageRowProps) {
  const isChannel = m.type === "channel";
  const heading = isChannel
    ? `#${(m as SearchChannelMessage).channel_name}`
    : (m as SearchDmMessage).sender_name;
  return (
    <Row active={active} onClick={onClick}>
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
          isChannel
            ? "bg-purple-500/10 text-purple-500"
            : "bg-orange-500/10 text-orange-500",
        )}
      >
        {isChannel ? <Hash className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-muted-foreground">{heading}</p>
        <p className="truncate text-sm">{m.text}</p>
      </div>
    </Row>
  );
}

interface SkillsBarProps {
  skills: SearchSkill[];
  baseIdx: number;
  selectedIdx: number;
  onSelect: (idx: number) => void;
}

function SkillsBar({ skills, baseIdx, selectedIdx, onSelect }: SkillsBarProps) {
  return (
    <div className="flex flex-wrap gap-1.5 px-3 pb-2">
      {skills.map((s, i) => {
        const idx = baseIdx + i;
        return (
          <button
            key={s.name}
            type="button"
            onClick={() => onSelect(idx)}
            className={cn(
              "inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/20",
              selectedIdx === idx && "ring-2 ring-primary",
            )}
          >
            {s.name}
            <span className="text-[10px] text-primary/60">{s.count}</span>
          </button>
        );
      })}
    </div>
  );
}

interface PanelProps {
  results: GlobalSearchResults;
  selectedIdx: number;
  onSelect: (idx: number) => void;
  t: ReturnType<typeof useTranslation>["t"];
}

function buildOffsets(r: GlobalSearchResults) {
  const v = r.vacancies.length;
  const s = v + r.skills.length;
  const p = s + r.people.length;
  const c = p + r.channels.length;
  return { vacancies: 0, skills: v, people: s, channels: p, messages: c };
}

function ResultsPanel({ results, selectedIdx, onSelect, t }: PanelProps) {
  const off = buildOffsets(results);
  return (
    <>
      {results.vacancies.length > 0 && (
        <Section icon={<Briefcase className="h-3.5 w-3.5" />} title={t("search.vacancies")}>
          {results.vacancies.map((v, i) => (
            <VacancyRow
              key={v.id}
              v={v}
              active={selectedIdx === off.vacancies + i}
              onClick={() => onSelect(off.vacancies + i)}
            />
          ))}
        </Section>
      )}
      {results.skills.length > 0 && (
        <Section
          icon={<Zap className="h-3.5 w-3.5" />}
          title={t("search.skills")}
          borderTop
        >
          <SkillsBar
            skills={results.skills}
            baseIdx={off.skills}
            selectedIdx={selectedIdx}
            onSelect={onSelect}
          />
        </Section>
      )}
      {results.people.length > 0 && (
        <Section
          icon={<Users className="h-3.5 w-3.5" />}
          title={t("search.people")}
          borderTop
        >
          {results.people.map((p, i) => (
            <PersonRow
              key={p.id}
              p={p}
              active={selectedIdx === off.people + i}
              onClick={() => onSelect(off.people + i)}
            />
          ))}
        </Section>
      )}
      {results.channels.length > 0 && (
        <Section
          icon={<Hash className="h-3.5 w-3.5" />}
          title={t("search.community")}
          borderTop
        >
          {results.channels.map((c, i) => (
            <ChannelRow
              key={c.slug}
              c={c}
              active={selectedIdx === off.channels + i}
              onClick={() => onSelect(off.channels + i)}
            />
          ))}
        </Section>
      )}
      {results.messages.length > 0 && (
        <Section
          icon={<MessageCircle className="h-3.5 w-3.5" />}
          title={t("search.messages")}
          borderTop
        >
          {results.messages.map((m, i) => (
            <MessageRow
              key={m.message_id}
              m={m}
              active={selectedIdx === off.messages + i}
              onClick={() => onSelect(off.messages + i)}
            />
          ))}
        </Section>
      )}
    </>
  );
}

function totalCount(r: GlobalSearchResults): number {
  return (
    r.vacancies.length +
    r.skills.length +
    r.people.length +
    r.channels.length +
    r.messages.length
  );
}

export function GlobalSearch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const role = useAppStore((s) => s.user?.role);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [state, dispatch] = useReducer(reducer, INITIAL);

  useDebouncedSearch(state.query, dispatch);
  useClickOutside([dropdownRef, inputRef], state.open, () =>
    dispatch({ kind: "close" }),
  );

  const actions = useMemo(
    () => (state.results ? buildActions(state.results, role, navigate) : []),
    [state.results, role, navigate],
  );

  const runAction = useCallback(
    async (idx: number) => {
      const action = actions[idx];
      if (!action) return;
      dispatch({ kind: "close" });
      try {
        await action.run();
      } finally {
        dispatch({ kind: "reset" });
      }
    },
    [actions],
  );

  const handleKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      dispatch({ kind: "close" });
      inputRef.current?.blur();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      dispatch({
        kind: "select",
        idx: Math.min(state.selectedIdx + 1, actions.length - 1),
      });
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      dispatch({ kind: "select", idx: Math.max(state.selectedIdx - 1, -1) });
      return;
    }
    if (e.key === "Enter" && state.selectedIdx >= 0) {
      e.preventDefault();
      void runAction(state.selectedIdx);
    }
  };

  const empty = state.results !== null && totalCount(state.results) === 0;

  return (
    <div className="relative w-full max-w-md">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          value={state.query}
          onChange={(e) => dispatch({ kind: "input", raw: e.target.value })}
          onFocus={() => {
            if (state.query.length >= MIN_CHARS && state.results)
              dispatch({ kind: "open" });
          }}
          onKeyDown={handleKey}
          placeholder={t("search.placeholder")}
          className="h-9 w-full rounded-md border-none bg-muted/50 pl-9 pr-3 text-sm outline-none transition-shadow focus:ring-1 focus:ring-ring"
        />
        {state.loading && (
          <div className="absolute right-2.5 top-2.5">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
          </div>
        )}
      </div>
      {state.open && (
        <div
          ref={dropdownRef}
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-popover shadow-2xl"
        >
          {state.loading && !state.results && (
            <div className="p-6 text-center text-sm text-muted-foreground">
              {t("search.searching")}
            </div>
          )}
          {empty && (
            <div className="p-6 text-center text-sm text-muted-foreground">
              {t("search.noResults")}
            </div>
          )}
          {state.results && !empty && (
            <ResultsPanel
              results={state.results}
              selectedIdx={state.selectedIdx}
              onSelect={(idx) => void runAction(idx)}
              t={t}
            />
          )}
        </div>
      )}
    </div>
  );
}

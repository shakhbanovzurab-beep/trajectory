import {
  ChangeEvent,
  KeyboardEvent,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";

import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { UserSearchResult } from "@/types/api";

interface MentionInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  onSubmit?: () => void;
}

const TRIGGER_RE = /(?:^|\s)@([a-zA-Z0-9_]{1,30})$/;

interface SuggestState {
  results: UserSearchResult[];
  highlight: number;
  open: boolean;
}

type SuggestAction =
  | { type: "close" }
  | { type: "results"; results: UserSearchResult[] }
  | { type: "move"; delta: number };

const CLOSED: SuggestState = { results: [], highlight: 0, open: false };

function suggestReducer(state: SuggestState, action: SuggestAction): SuggestState {
  if (action.type === "close") return CLOSED;
  if (action.type === "results") {
    return { results: action.results, highlight: 0, open: action.results.length > 0 };
  }
  const len = state.results.length;
  if (len === 0) return state;
  return { ...state, highlight: (state.highlight + action.delta + len) % len };
}

async function fetchSuggestions(prefix: string): Promise<UserSearchResult[]> {
  try {
    return await api.get<UserSearchResult[]>(
      `/api/usernames/search?q=${encodeURIComponent(prefix)}`,
    );
  } catch {
    return [];
  }
}

export function MentionInput({
  value,
  onChange,
  placeholder,
  disabled,
  onSubmit,
}: MentionInputProps) {
  const { t } = useTranslation();
  const [suggest, dispatch] = useReducer(suggestReducer, CLOSED);
  const inputRef = useRef<HTMLInputElement>(null);

  const trigger = useMemo(() => {
    const match = value.match(TRIGGER_RE);
    return match ? match[1].toLowerCase() : null;
  }, [value]);

  useEffect(() => {
    if (!trigger) {
      dispatch({ type: "close" });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void fetchSuggestions(trigger).then((data) => {
        if (!cancelled) dispatch({ type: "results", results: data });
      });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trigger]);

  function applySuggestion(username: string) {
    const replaced = value.replace(TRIGGER_RE, (full) => {
      const prefix = full.startsWith("@") ? "" : full[0];
      return `${prefix}@${username} `;
    });
    onChange(replaced);
    dispatch({ type: "close" });
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange(event.target.value);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const { open, results, highlight } = suggest;
    if (open && results.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        dispatch({ type: "move", delta: 1 });
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        dispatch({ type: "move", delta: -1 });
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        const choice = results[highlight];
        if (choice?.username) {
          event.preventDefault();
          applySuggestion(choice.username);
          return;
        }
      }
      if (event.key === "Escape") {
        dispatch({ type: "close" });
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey && onSubmit) {
      event.preventDefault();
      onSubmit();
    }
  }

  return (
    <div className="relative w-full">
      <Input
        ref={inputRef}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
      />
      {suggest.open && suggest.results.length > 0 && (
        <ul
          role="listbox"
          aria-label={t("mentions.dropdown")}
          className="absolute bottom-full left-0 z-20 mb-2 max-h-56 w-full overflow-auto rounded-md border border-border bg-popover shadow-lg"
        >
          {suggest.results.map((user, idx) => (
            <li key={user.id}>
              <button
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault();
                  if (user.username) applySuggestion(user.username);
                }}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent",
                  idx === suggest.highlight && "bg-accent",
                )}
              >
                <span className="font-medium">@{user.username}</span>
                {user.full_name && (
                  <span className="truncate text-xs text-muted-foreground">
                    {user.full_name}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

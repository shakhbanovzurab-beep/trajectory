import { useMemo } from "react";

import { cn } from "@/lib/utils";

interface MessageBodyProps {
  body: string;
  className?: string;
  mentionMe?: boolean;
}

const MENTION_RE = /@([a-zA-Z0-9_]{3,30})/g;

interface Token {
  kind: "text" | "mention";
  value: string;
  offset: number;
}

function tokenize(body: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  for (const match of body.matchAll(MENTION_RE)) {
    const start = match.index ?? 0;
    if (start > last) {
      tokens.push({ kind: "text", value: body.slice(last, start), offset: last });
    }
    tokens.push({ kind: "mention", value: match[1], offset: start });
    last = start + match[0].length;
  }
  if (last < body.length) {
    tokens.push({ kind: "text", value: body.slice(last), offset: last });
  }
  return tokens;
}

export function MessageBody({ body, className, mentionMe }: MessageBodyProps) {
  const tokens = useMemo(() => tokenize(body), [body]);
  return (
    <p className={cn("whitespace-pre-wrap break-words", className)}>
      {tokens.map((token) =>
        token.kind === "mention" ? (
          <span
            key={`m:${token.offset}`}
            className={cn(
              "rounded bg-primary/15 px-1 font-medium text-primary",
              mentionMe && "bg-primary/30",
            )}
          >
            @{token.value}
          </span>
        ) : (
          <span key={`t:${token.offset}`}>{token.value}</span>
        ),
      )}
    </p>
  );
}

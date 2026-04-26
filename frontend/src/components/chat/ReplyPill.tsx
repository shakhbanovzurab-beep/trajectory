import { Reply, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";

interface ReplyPillProps {
  authorName: string;
  preview: string;
  onCancel: () => void;
}

export function ReplyPill({ authorName, preview, onCancel }: ReplyPillProps) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2 rounded-md bg-muted/40 px-3 py-2 shadow-[inset_3px_0_0_0_hsl(var(--primary))]">
      <Reply className="h-4 w-4 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold text-primary">
          {t("chat.replyTo", { name: authorName })}
        </p>
        <p className="truncate text-xs text-muted-foreground">{preview || "—"}</p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onCancel}
        aria-label={t("common.cancel")}
        className="h-7 w-7"
      >
        <X className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

interface QuotedProps {
  authorName: string;
  preview: string;
}

export function QuotedSnippet({ authorName, preview }: QuotedProps) {
  return (
    <div className="mb-1 rounded-md bg-current/5 px-2 py-1 shadow-[inset_2px_0_0_0_currentColor]">
      <p className="text-[10px] font-semibold opacity-80">{authorName}</p>
      <p className="line-clamp-2 text-xs opacity-70">{preview}</p>
    </div>
  );
}

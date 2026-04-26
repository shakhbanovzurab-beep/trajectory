import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Smile } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAppStore } from "@/lib/store";

interface EmojiPickerProps {
  onPick: (emoji: string) => void;
  disabled?: boolean;
}

interface EmojiSelection {
  native?: string;
}

interface PickerInnerProps {
  language: string;
  onSelect: (emoji: EmojiSelection) => void;
}

const PickerInner = lazy(async () => {
  const [pickerModule, dataModule] = await Promise.all([
    import("@emoji-mart/react"),
    import("@emoji-mart/data"),
  ]);
  const Picker = pickerModule.default;
  const data = dataModule.default;
  const Inner = ({ language, onSelect }: PickerInnerProps) => (
    <Picker
      data={data}
      locale={language}
      theme="auto"
      previewPosition="none"
      skinTonePosition="none"
      onEmojiSelect={onSelect}
    />
  );
  return { default: Inner };
});

export function EmojiPicker({ onPick, disabled }: EmojiPickerProps) {
  const language = useAppStore((s) => s.language);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = wrapperRef.current;
    if (!node) return;
    node.style.setProperty("--em-rgb-background", "0,0,0");
  }, [open]);

  const handleSelect = (emoji: EmojiSelection) => {
    if (emoji.native) onPick(emoji.native);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label="Emoji"
        >
          <Smile className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="end" sideOffset={6}>
        <div ref={wrapperRef}>
          {open && (
            <Suspense
              fallback={
                <div className="grid h-[360px] w-[320px] place-items-center text-xs text-muted-foreground">
                  …
                </div>
              }
            >
              <PickerInner language={language} onSelect={handleSelect} />
            </Suspense>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

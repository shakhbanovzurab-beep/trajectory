import { useRef } from "react";

import { cn } from "@/lib/utils";

interface CodeInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
}

const KEYS = ["c0", "c1", "c2", "c3", "c4", "c5", "c6", "c7"] as const;

export function CodeInput({
  value,
  onChange,
  length = 6,
  autoFocus = true,
  disabled = false,
  className,
}: CodeInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const focusedOnMount = useRef(false);

  function setDigit(index: number, digit: string) {
    if (disabled) return;
    const clean = digit.replace(/\D/g, "").slice(0, 1);
    const arr = value.split("").slice(0, length);
    while (arr.length < length) arr.push("");
    arr[index] = clean;
    onChange(arr.join(""));
    if (clean && index < length - 1) refs.current[index + 1]?.focus();
  }

  function handlePaste(event: React.ClipboardEvent<HTMLDivElement>) {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    event.preventDefault();
    onChange(pasted.padEnd(length, "").slice(0, length));
    refs.current[Math.min(pasted.length, length - 1)]?.focus();
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !value[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
    if (event.key === "ArrowLeft" && index > 0) refs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < length - 1) refs.current[index + 1]?.focus();
  }

  return (
    <div className={cn("flex justify-center gap-2", className)} onPaste={handlePaste}>
      {Array.from({ length }, (_, i) => (
        <input
          key={KEYS[i]}
          ref={(el) => {
            refs.current[i] = el;
            if (autoFocus && i === 0 && el && !focusedOnMount.current) {
              focusedOnMount.current = true;
              el.focus();
            }
          }}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={1}
          value={value[i] ?? ""}
          onChange={(e) => setDigit(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          disabled={disabled}
          className="h-14 w-12 rounded-md border border-input bg-background text-center text-2xl font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
        />
      ))}
    </div>
  );
}

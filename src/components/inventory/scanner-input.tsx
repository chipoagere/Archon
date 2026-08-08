"use client";

import * as React from "react";
import { IconKeyboard, IconScan } from "@tabler/icons-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/src/lib/utils";

/**
 * Barcode capture from a USB scanner.
 *
 * A USB scanner is a keyboard: it types the code and presses Enter. So this is
 * an ordinary focused input — no drivers, no permissions, no camera prompt,
 * nothing to configure. Plug the scanner in, point it at a box, done.
 *
 * The field re-arms itself between scans so a whole delivery can be booked in
 * without touching the mouse, and it still accepts a code typed by hand when
 * a barcode is damaged or missing.
 */

/** Characters typed faster than this are taken to be a scanner, not a person. */
const SCANNER_MAX_INTERVAL_MS = 35;
const MIN_CODE_LENGTH = 3;

export function ScannerInput({
  onScan,
  label,
  placeholder = "Scan or type a code…",
  autoFocus = true,
  disabled,
  hint,
  className,
}: {
  onScan: (code: string) => void;
  label?: string;
  placeholder?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  hint?: string;
  className?: string;
}) {
  const [value, setValue] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const lastKeyAt = React.useRef<number>(0);
  const looksLikeScanner = React.useRef(false);

  const submit = React.useCallback(
    (code: string) => {
      const trimmed = code.trim();
      if (trimmed.length < MIN_CODE_LENGTH) return;
      setValue("");
      looksLikeScanner.current = false;
      onScan(trimmed);
    },
    [onScan],
  );

  // Keep focus on the field so consecutive scans land without a click. A
  // stockroom operator has a scanner in one hand and a box in the other.
  React.useEffect(() => {
    if (disabled || !autoFocus) return;
    const timer = setInterval(() => {
      const active = document.activeElement;
      const isFormField =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement;
      // Never steal focus from another field the user is actually filling in.
      if (!isFormField) inputRef.current?.focus();
    }, 800);
    return () => clearInterval(timer);
  }, [disabled, autoFocus]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const now = performance.now();
    const gap = now - lastKeyAt.current;
    lastKeyAt.current = now;

    if (e.key === "Enter") {
      e.preventDefault();
      submit(value);
      return;
    }

    if (e.key.length === 1 && gap < SCANNER_MAX_INTERVAL_MS) {
      looksLikeScanner.current = true;
    }
  };

  return (
    <div className={cn("space-y-2", className)}>
      {label && (
        <div className="flex items-center gap-2">
          <IconKeyboard className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs font-medium">{label}</span>
        </div>
      )}

      <div className="relative">
        <IconScan className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          ref={inputRef}
          value={value}
          disabled={disabled}
          autoFocus={autoFocus}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="pl-9 h-11 font-mono text-sm"
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <p className="text-[11px] text-muted-foreground">
        {hint ??
          "Point the USB scanner at the barcode and pull the trigger — it types the code itself. You can also type one and press Enter."}
      </p>
    </div>
  );
}

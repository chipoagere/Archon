"use client";

import { IconAlertTriangle, IconArrowDown, IconArrowUp } from "@tabler/icons-react";
import { cn } from "@/src/lib/utils";
import { FLAG_LABELS, FLAG_MARKS, isCritical } from "@/src/lib/lab/reference-range";
import type { ResultFlag } from "@/src/lib/db/schema";

/**
 * The flag beside a result.
 *
 * A critical value is visually distinct from a merely abnormal one — filled
 * red with an alert icon rather than a tinted outline — because the two call
 * for different actions: one goes on the report, the other means somebody
 * telephones the ward. Colour is never the only signal; each state also
 * carries its own letter (L, H, LL, HH, A) and an accessible label.
 */
export function ResultFlagBadge({
  flag,
  className,
  showLabel = false,
}: {
  flag: ResultFlag;
  className?: string;
  showLabel?: boolean;
}) {
  if (flag === "NOT_EVALUATED") return null;

  const critical = isCritical(flag);
  const low = flag === "LOW" || flag === "CRITICAL_LOW";
  const high = flag === "HIGH" || flag === "CRITICAL_HIGH";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none border",
        critical && "bg-destructive text-white border-destructive",
        !critical && flag === "NORMAL" && "bg-emerald-50 text-emerald-800 border-emerald-200",
        !critical && (low || high) && "bg-amber-50 text-amber-900 border-amber-300",
        !critical && flag === "ABNORMAL" && "bg-amber-50 text-amber-900 border-amber-300",
        className,
      )}
      title={FLAG_LABELS[flag]}
    >
      {critical && <IconAlertTriangle className="h-2.5 w-2.5" />}
      {!critical && low && <IconArrowDown className="h-2.5 w-2.5" />}
      {!critical && high && <IconArrowUp className="h-2.5 w-2.5" />}
      <span>{showLabel ? FLAG_LABELS[flag] : FLAG_MARKS[flag]}</span>
      <span className="sr-only">{FLAG_LABELS[flag]}</span>
    </span>
  );
}

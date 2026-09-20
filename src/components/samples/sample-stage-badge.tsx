"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/src/lib/utils";

const stageStatusColors: Record<string, string> = {
  PENDING: "bg-muted text-muted-foreground",
  IN_PROGRESS: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  COMPLETED: "bg-green-500/10 text-green-600 dark:text-green-400",
  SKIPPED: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400",
  REJECTED: "bg-red-500/10 text-red-600 dark:text-red-400",
};

const sampleStatusColors: Record<string, string> = {
  IN_PROGRESS: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  COMPLETED: "bg-green-500/10 text-green-600 dark:text-green-400",
  ON_HOLD: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
  REJECTED: "bg-red-500/10 text-red-600 dark:text-red-400",
};

export function SampleStageBadge({
  stageName,
  status,
  className,
}: {
  stageName?: string;
  status: string;
  className?: string;
}) {
  const colorClass =
    stageStatusColors[status] || sampleStatusColors[status] || "bg-muted text-muted-foreground";

  return (
    <Badge
      variant="secondary"
      className={cn("font-medium border-0", colorClass, className)}
    >
      {stageName ? `${stageName} · ${status}` : status}
    </Badge>
  );
}

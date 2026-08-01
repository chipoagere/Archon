import { cn } from "@/src/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react"
import { Loading03Icon } from "@hugeicons/core-free-icons"

// HugeiconsIcon types `strokeWidth` as `number`, while SVG props allow
// `string | number`. Excluding it from the spread keeps the two compatible.
type SpinnerProps = Omit<React.ComponentProps<"svg">, "strokeWidth">

function Spinner({ className, ...props }: SpinnerProps) {
  return (
    <HugeiconsIcon
      icon={Loading03Icon}
      strokeWidth={2}
      role="status"
      aria-label="Loading"
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  )
}

export { Spinner }

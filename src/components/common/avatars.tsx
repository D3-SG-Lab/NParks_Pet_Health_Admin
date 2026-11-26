import { animalInitials, initials } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Role } from "@/types/domain"

const SIZE = {
  sm: "size-8 rounded-[9px] text-[11px]",
  md: "size-10 rounded-[11px] text-xs",
  lg: "size-20 rounded-[22px] text-2xl",
} as const

/** Animal avatar — grey rounded tile with ink initials ("YY", "OR"). */
export function AnimalAvatar({
  name,
  size = "md",
  className,
}: {
  name: string
  speciesId?: string
  size?: keyof typeof SIZE
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center bg-muted font-bold tracking-wide text-foreground/85",
        SIZE[size],
        className
      )}
    >
      {animalInitials(name)}
    </span>
  )
}

/** User avatar — same tile; white on the sidebar user card ("JT", "SW"). */
export function UserAvatar({
  name,
  size = "md",
  className,
  inverse,
}: {
  name: string
  role?: Role
  size?: keyof typeof SIZE
  className?: string
  /** White tile (on grey backgrounds). */
  inverse?: boolean
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-bold text-foreground/85",
        inverse ? "bg-card" : "bg-muted",
        SIZE[size],
        className
      )}
    >
      {initials(name)}
    </span>
  )
}

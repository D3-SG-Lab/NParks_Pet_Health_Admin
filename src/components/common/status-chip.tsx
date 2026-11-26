import type { ReactNode } from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/**
 * Tag pills from the design ("KC2-2", "Due 16:00", "Overdue", "Live", "Open",
 * "Needs review"): soft tinted background, coloured word.
 */
export const chipVariants = cva(
  "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap",
  {
    variants: {
      tone: {
        success: "bg-success-soft text-success",
        warning: "bg-warning-soft text-warning",
        abnormal: "bg-abnormal-soft text-abnormal",
        danger: "bg-destructive-soft text-destructive",
        info: "bg-info-soft text-info",
        neutral: "bg-muted text-neutral",
        ai: "bg-ai-soft text-ai",
        navy: "bg-primary text-primary-foreground",
        primary: "bg-muted text-foreground",
      },
      size: {
        default: "",
        sm: "h-5 px-2 text-[11px]",
      },
      outline: {
        true: "border",
        false: "",
      },
    },
    compoundVariants: [
      { tone: "success", outline: true, className: "border-success-border" },
      { tone: "warning", outline: true, className: "border-warning-border" },
      { tone: "danger", outline: true, className: "border-destructive-border" },
      { tone: "info", outline: true, className: "border-info-border" },
      { tone: "ai", outline: true, className: "border-ai-border" },
      { tone: "primary", outline: true, className: "border-border-strong" },
    ],
    defaultVariants: { tone: "neutral", size: "default", outline: false },
  }
)

export type ChipTone = NonNullable<VariantProps<typeof chipVariants>["tone"]>

interface StatusChipProps extends VariantProps<typeof chipVariants> {
  children: ReactNode
  /** Leading status dot. */
  dot?: boolean
  icon?: ReactNode
  className?: string
  title?: string
}

/** Tinted tag pill. For row statuses use {@link StatusDot} ("Status = dot + word"). */
export function StatusChip({ children, tone, size, outline, dot, icon, className, title }: StatusChipProps) {
  return (
    <span className={cn(chipVariants({ tone, size, outline }), className)} title={title}>
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden /> : null}
      {icon}
      {children}
    </span>
  )
}

const DOT_TEXT: Record<ChipTone, string> = {
  success: "text-success",
  warning: "text-warning",
  abnormal: "text-abnormal",
  danger: "text-destructive",
  info: "text-info",
  neutral: "text-neutral",
  ai: "text-ai",
  navy: "text-foreground",
  primary: "text-foreground",
}

/**
 * "Status = dot + word" (design rule). Colour only when something needs attention:
 * neutral statuses use the grey dot and the body text colour.
 */
export function StatusDot({
  children,
  tone = "neutral",
  className,
  strong = true,
}: {
  children: ReactNode
  tone?: ChipTone
  className?: string
  /** Semibold word (default); false for quieter table cells. */
  strong?: boolean
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-sm whitespace-nowrap",
        strong && "font-semibold",
        tone === "neutral" ? "text-foreground/80" : DOT_TEXT[tone],
        className
      )}
    >
      <span className={cn("size-2 shrink-0 rounded-full bg-current", tone === "neutral" && "text-neutral")} aria-hidden />
      {children}
    </span>
  )
}

/** Kennel code pill ("KC2-2"). */
export function KennelCode({ code, className }: { code: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center rounded-full bg-muted px-2.5 text-[13px] font-semibold tracking-tight whitespace-nowrap text-foreground",
        className
      )}
    >
      {code}
    </span>
  )
}

/** Numeric count pill used in nav and tabs ("5", "3"). */
export function CountPill({
  children,
  tone = "muted",
  className,
}: {
  children: ReactNode
  tone?: "muted" | "warning" | "inverse" | "primary"
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 min-w-8 items-center justify-center rounded-full px-2 text-xs font-semibold tabular-nums",
        tone === "muted" && "bg-muted text-foreground/80",
        tone === "warning" && "bg-warning-soft text-warning",
        tone === "inverse" && "bg-white text-foreground",
        tone === "primary" && "bg-primary text-primary-foreground",
        className
      )}
    >
      {children}
    </span>
  )
}

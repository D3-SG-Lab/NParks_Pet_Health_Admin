import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

type Tone = "default" | "success" | "info" | "warning" | "danger" | "abnormal"

const SUB_TONE: Record<Tone, string> = {
  default: "text-muted-foreground",
  success: "text-success",
  info: "text-info",
  warning: "text-warning",
  danger: "text-destructive font-semibold",
  abnormal: "text-abnormal font-semibold",
}

interface KpiCardProps {
  label: string
  value: ReactNode
  /** Small denominator after the value ("/42"). */
  of?: ReactNode
  sub?: ReactNode
  /** Colour of the sub-line — colour only when something needs attention. */
  tone?: Tone
  /** Visual on the right (sparkline bars, progress ring). */
  visual?: ReactNode
  onClick?: () => void
  loading?: boolean
  className?: string
  /** @deprecated kept for older call sites; the design no longer tints whole cards. */
  emphasis?: boolean
  /** @deprecated use `visual`. */
  progress?: number
}

/** Metric card: 14px label, 40/700 metric, coloured sub-line, optional visual. */
export function KpiCard({ label, value, of, sub, tone = "default", visual, onClick, loading, className }: KpiCardProps) {
  const Tag = onClick ? "button" : "div"
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex min-h-[148px] flex-col rounded-2xl bg-card p-6 text-left shadow-[var(--shadow-card)] transition-shadow",
        onClick && "hover:shadow-[var(--shadow-raised)] focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
        className
      )}
    >
      <span className="text-sm font-medium text-foreground/75">{label}</span>
      <span className="mt-3 flex items-center justify-between gap-3">
        {loading ? (
          <span className="h-11 w-16 animate-pulse rounded-lg bg-muted" />
        ) : (
          <span className="text-metric text-foreground">
            {value}
            {of !== undefined ? <span className="text-2xl font-semibold text-muted-foreground">/{of}</span> : null}
          </span>
        )}
        {visual}
      </span>
      {sub ? <span className={cn("mt-auto pt-3 text-[13px]", SUB_TONE[tone])}>{sub}</span> : null}
    </Tag>
  )
}

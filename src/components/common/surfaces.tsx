import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/** White card (radius 20, soft shadow, no border). Design rule: no nested cards. */
export function Panel({
  children,
  className,
  as: Tag = "section",
}: {
  children: ReactNode
  className?: string
  as?: "section" | "div" | "aside"
}) {
  return <Tag className={cn("rounded-2xl bg-card shadow-[var(--shadow-card)]", className)}>{children}</Tag>
}

export function PanelHeader({
  title,
  actions,
  description,
  className,
}: {
  title: ReactNode
  actions?: ReactNode
  description?: ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 px-6 pt-6 pb-4 sm:px-7", className)}>
      <div className="min-w-0">
        <h2 className="text-section text-foreground">{title}</h2>
        {description ? <p className="mt-1 text-[13px] text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

/** Small label inside a card ("Assigned to", "Evidence · 4", "Medication"). */
export function SectionLabel({ children, className, actions }: { children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <div className={cn("flex items-center justify-between gap-2", className)}>
      <h3 className="text-[15px] font-bold text-foreground">{children}</h3>
      {actions}
    </div>
  )
}

/** Thin ink progress bar (stay "Day 12 of 30", block checks). */
export function ProgressBar({ value, className, tone = "primary" }: { value: number; className?: string; tone?: "primary" | "success" }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={cn("h-full rounded-full", tone === "success" ? "bg-success" : "bg-primary")} style={{ width: `${pct}%` }} />
    </div>
  )
}

/** Progress ring (dashboard "AM inspections 30/42", inspections header). */
export function ProgressRing({
  value,
  size = 56,
  stroke = 6,
  className,
}: {
  value: number
  size?: number
  stroke?: number
  className?: string
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = Math.min(1, Math.max(0, value))
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={cn("shrink-0 -rotate-90", className)} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--primary)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${c * pct} ${c}`}
      />
    </svg>
  )
}

/** Key/value list ("Arrived — 10 Oct 2026"). */
export function DetailList({ items, className }: { items: { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)] gap-x-4 gap-y-3.5 text-[15px]", className)}>
      {items.map((item) => (
        <div key={item.label} className="contents">
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="font-semibold text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

import Link from "next/link"
import type { ReactNode } from "react"
import { ArrowLeft, ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"

interface PageHeaderProps {
  title: ReactNode
  /** Meta line above the title ("42 active stays · KC1–KC3"). */
  eyebrow?: ReactNode
  /** One-line description under the title (rarely used — prefer the eyebrow). */
  description?: ReactNode
  actions?: ReactNode
  meta?: ReactNode
  /** Back pill above the header ("← Animals"). */
  back?: { href: string; label: string }
  className?: string
}

/** Pill back link ("← Animals", "← Settings"). */
export function BackLink({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "no-print inline-flex h-10 items-center gap-1.5 rounded-full border border-border-strong bg-card px-4 text-[15px] font-semibold text-foreground hover:bg-subtle focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
        className
      )}
    >
      <ArrowLeft className="size-4" aria-hidden />
      {label}
    </Link>
  )
}

/** Page header: eyebrow meta line, 32/700 title, actions on the right. */
export function PageHeader({ title, eyebrow, description, actions, meta, back, className }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-5", className)}>
      {back ? <BackLink href={back.href} label={back.label} className="self-start" /> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {eyebrow ? <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">{eyebrow}</p> : null}
          <h1 className="sm:text-page-title text-[28px] leading-9 font-bold tracking-[-0.02em] text-foreground">{title}</h1>
          {description ? <p className="mt-1.5 text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {actions || meta ? (
          <div className="no-print flex flex-wrap items-center gap-2.5 sm:justify-end">
            {meta}
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-muted-foreground">
      {items.map((item, i) => (
        <span key={item.label} className="flex items-center gap-1.5">
          {i > 0 ? <ChevronRight className="size-3.5" aria-hidden /> : null}
          {item.href ? (
            <Link href={item.href} className="hover:text-foreground hover:underline">
              {item.label}
            </Link>
          ) : (
            <span className="text-foreground" aria-current="page">
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  )
}

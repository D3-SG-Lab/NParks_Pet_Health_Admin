"use client"

import { useState, type ReactNode } from "react"
import { Sparkles } from "lucide-react"

import { fmtRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { AiSummary } from "@/types/domain"

/** Numbered citation chip ("1", "2") linking a statement to its source record. */
export function CitationChip({
  n,
  refId,
  label,
  onClick,
}: {
  n: number
  refId: string
  label?: string
  onClick?: (refId: string) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onClick?.(refId)}
      title={`Source: ${label ?? refId}`}
      aria-label={`Citation ${n}: ${label ?? refId}`}
      className="inline-flex h-7 items-center gap-1.5 rounded-full bg-card px-2.5 text-xs font-semibold text-ai hover:bg-white/70 focus-visible:ring-2 focus-visible:ring-ai/30 focus-visible:outline-none"
    >
      <span className="tabular-nums">{n}</span>
      {label ? <span className="max-w-[180px] truncate font-medium text-foreground/80">{label}</span> : null}
    </button>
  )
}

interface AiCardProps {
  title?: string
  summary: AiSummary
  /** Called when a source is clicked (open the source record). */
  onCite?: (refId: string) => void
  /** Labels for source refs (otherwise the ref id is shown in the tooltip only). */
  sourceLabel?: (refId: string) => string | undefined
  footer?: ReactNode
  variant?: "list" | "inline"
  className?: string
  /** Text when there is no summary yet. */
  emptyText?: string
}

/**
 * AI summary card ("✦ AI summary · 2 min ago"): a short paragraph and
 * "See N sources" — every statement keeps its citations.
 */
export function AiSummaryCard({
  title = "AI summary",
  summary,
  onCite,
  sourceLabel,
  footer,
  variant = "inline",
  className,
  emptyText = "No AI summary yet. It appears once there are records to summarise.",
}: AiCardProps) {
  const [showSources, setShowSources] = useState(false)
  const sources = Array.from(new Set(summary.bullets.flatMap((b) => b.citations)))
  return (
    <section className={cn("rounded-2xl bg-ai-soft p-6 shadow-[var(--shadow-card)]", className)} aria-label={title}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-base font-semibold text-ai">
          <Sparkles className="size-4" aria-hidden />
          {title}
        </p>
        {summary.bullets.length ? <span className="text-[13px] text-muted-foreground">{fmtRelative(summary.updatedAt)}</span> : null}
      </div>
      {summary.bullets.length === 0 ? (
        <p className="text-[15px] text-muted-foreground">{emptyText}</p>
      ) : variant === "list" ? (
        <ul className="space-y-2 text-[15px] leading-relaxed text-foreground">
          {summary.bullets.map((b, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-2.5 size-1 shrink-0 rounded-full bg-foreground" aria-hidden />
              <span>{b.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[15px] leading-relaxed text-foreground">
          {summary.bullets.map((b, i) => (
            <span key={i}>{b.text.replace(/\.$/, "")}. </span>
          ))}
        </p>
      )}
      {sources.length ? (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowSources((v) => !v)}
            aria-expanded={showSources}
            className="text-sm font-semibold text-link hover:underline focus-visible:underline focus-visible:outline-none"
          >
            {showSources ? "Hide sources" : `See ${sources.length} source${sources.length === 1 ? "" : "s"}`}
          </button>
          {showSources ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {sources.map((refId, i) => (
                <CitationChip key={refId} n={i + 1} refId={refId} label={sourceLabel?.(refId)} onClick={onCite} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {footer ? <div className="mt-3 text-xs text-muted-foreground">{footer}</div> : null}
    </section>
  )
}

/** Small blue info note ("Species names also help the AI match animals."). */
export function AiNote({ children, className, aside }: { children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <div className={cn("flex items-start gap-3 rounded-2xl bg-ai-soft px-4 py-3.5 text-sm text-ai", className)}>
      <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
      {aside ? <div className="shrink-0 font-mono text-xs">{aside}</div> : null}
    </div>
  )
}

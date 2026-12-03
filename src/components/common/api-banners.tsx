import type { ReactNode } from "react"
import { CloudOff, Info, Sparkles, TriangleAlert } from "lucide-react"

import { cn } from "@/lib/utils"
import { isApiMode, isDemoData, type DemoArea } from "@/services/api/config"

/**
 * API mode only: marks a screen or section that still runs on the local mock
 * data because the NParksPetHealth API has no endpoint for it.
 */
export function MockDataBanner({ what, message, className }: { what: string; message?: ReactNode; className?: string }) {
  if (!isApiMode()) return null
  return (
    <div role="note" className={cn("flex items-start gap-2.5 rounded-2xl bg-ai-soft px-4 py-3 text-[13px] text-foreground", className)}>
      <CloudOff className="mt-0.5 size-4 shrink-0 text-ai" aria-hidden />
      <span>
        <span className="font-semibold">Demo data · no API yet.</span>{" "}
        {message ?? <>{what} has no endpoint in the NParksPetHealth API, so this shows local demo data. Changes stay in this browser.</>}
      </span>
    </div>
  )
}

const DEMO_TEXT: Record<DemoArea, { title: string; body: string }> = {
  review: {
    title: "Demo AI data.",
    body: "The AI routing endpoints aren’t ready yet, so these observations and AI suggestions are sample data on your live animals. Confirming a route isn’t sent to the API; reload to start over.",
  },
  cases: {
    title: "Demo case data.",
    body: "These cases are sample data on your live animals, in the API’s case format. Assigning, follow-ups and closing aren’t sent to the API; reload to start over.",
  },
  medication: {
    title: "Demo medication data.",
    body: "These doses are sample schedules on your live animals, in the API’s medication format. Recording a dose isn’t sent to the API; reload to start over.",
  },
}

/**
 * API mode with an area on demo data (NEXT_PUBLIC_AI_ROUTING / NEXT_PUBLIC_CASES_DATA /
 * NEXT_PUBLIC_MEDICATION_DATA = demo): the screen shows local, API-shaped sample responses.
 */
export function DemoDataBanner({ area, className }: { area: DemoArea; className?: string }) {
  if (!isDemoData(area)) return null
  const t = DEMO_TEXT[area]
  return (
    <div role="note" className={cn("flex items-start gap-2.5 rounded-2xl bg-ai-soft px-4 py-3 text-[13px] text-foreground", className)}>
      <Sparkles className="mt-0.5 size-4 shrink-0 text-ai" aria-hidden />
      <span>
        <span className="font-semibold">{t.title}</span> {t.body}
      </span>
    </div>
  )
}

/** One line for screens that mix several areas (Today): which of them are demo data. */
export function DemoDataSummary({ className }: { className?: string }) {
  const areas = (["cases", "medication", "review"] as const).filter(isDemoData)
  if (areas.length === 0) return null
  const names = areas.map((a) => (a === "review" ? "AI review" : a))
  return (
    <div role="note" className={cn("flex items-start gap-2.5 rounded-2xl bg-ai-soft px-4 py-3 text-[13px] text-foreground", className)}>
      <Sparkles className="mt-0.5 size-4 shrink-0 text-ai" aria-hidden />
      <span>
        <span className="font-semibold">Demo data:</span> {names.join(", ")}. These parts show sample data on your live animals until their
        API endpoints are switched on; changes to them aren’t sent to the API.
      </span>
    </div>
  )
}

/**
 * API mode only: marks a screen built from live API data that the API doesn't
 * serve directly (e.g. health cases derived from inspections and observations).
 */
export function DerivedDataBanner({ children, className }: { children: ReactNode; className?: string }) {
  if (!isApiMode()) return null
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-2.5 rounded-2xl bg-card px-4 py-3 text-[13px] text-foreground shadow-[var(--shadow-card)]",
        className
      )}
    >
      <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span>
        <span className="font-semibold">Live data · read-only.</span> {children}
      </span>
    </div>
  )
}

/** Parts of a screen the API couldn't load — shown instead of failing silently. */
export function ApiNotices({ notices, className }: { notices?: string[] | null; className?: string }) {
  if (!notices || notices.length === 0) return null
  return (
    <div role="status" className={cn("flex items-start gap-2.5 rounded-2xl bg-warning-soft px-4 py-3 text-[13px] text-warning", className)}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <ul className="space-y-0.5">
        {notices.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  )
}

"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { ApiNotices } from "@/components/common/api-banners"
import { EvidenceViewer, MediaThumb } from "@/components/common/evidence"
import { PageTabs } from "@/components/common/filters"
import { EmptyState, PanelSkeleton, QueryError } from "@/components/common/states"
import { Panel } from "@/components/common/surfaces"
import { Button } from "@/components/ui/button"
import { todayISO, addDays } from "@/lib/clock"
import { fmtDayShort, fmtTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { getTimeline } from "@/services/animals"
import type { TimelineEntry, TimelineType } from "@/services/derive"
import type { MediaRef } from "@/types/domain"

const PAGE = 5

export interface TimelineFocus {
  refId: string
  /** Increments on each citation click so the same ref can be re-focused. */
  nonce: number
}

/** Two-letter tile per record ("AM", "PM", "RX", "OB", "IN", "CS"). */
function tileOf(e: TimelineEntry): { code: string; className: string } {
  const abnormal = e.tone === "abnormal"
  switch (e.type) {
    case "inspection": {
      const session = /\bPM\b/i.test(e.title) ? "PM" : /\bAM\b/i.test(e.title) ? "AM" : "CK"
      return { code: session, className: abnormal ? "bg-warning-soft text-warning" : "bg-success-soft text-success" }
    }
    case "observation":
      return { code: "OB", className: "bg-warning-soft text-warning" }
    case "medication":
      return { code: "RX", className: "bg-muted text-foreground/80" }
    case "exam":
      return { code: "IN", className: "bg-muted text-foreground/80" }
    default:
      return { code: "CS", className: "bg-info-soft text-info" }
  }
}

function dayLabel(at: string): string {
  const day = at.slice(0, 10)
  if (day === todayISO()) return "Today"
  if (day === addDays(todayISO(), -1)) return "Yesterday"
  return fmtDayShort(at)
}

type Filter = TimelineType | "all"

/** Health record timeline: All · Inspections · Observations · Meds, newest first, "Load earlier". */
export function HealthRecord({
  animalId,
  animalLabel,
  focus,
}: {
  animalId: string
  arrivalDate?: string
  animalLabel: string
  focus: TimelineFocus | null
}) {
  const [type, setType] = useState<Filter>("all")
  const [limit, setLimit] = useState(PAGE)
  const [viewer, setViewer] = useState<{ items: MediaRef[]; index: number | null; title: string }>({ items: [], index: null, title: "" })
  const [appliedFocus, setAppliedFocus] = useState<number | null>(null)

  // A citation click resets the filter so the cited record is listed.
  if (focus && focus.nonce !== appliedFocus) {
    setAppliedFocus(focus.nonce)
    setType("all")
    setLimit(500)
  }

  const q = useQuery({
    queryKey: ["timeline", animalId, type, "stay", limit],
    queryFn: () => getTimeline(animalId, { type, period: "stay", limit }),
    placeholderData: keepPreviousData,
  })

  useEffect(() => {
    if (!focus || !q.data) return
    const el = document.querySelector<HTMLElement>(`[data-ref="${CSS.escape(focus.refId)}"]`)
    el?.scrollIntoView({ behavior: "smooth", block: "center" })
  }, [focus, q.data])

  const entries = q.data?.entries ?? []

  return (
    <Panel className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-6 pb-2 sm:px-7">
        <h2 className="text-section">Health record</h2>
        <PageTabs
          value={type}
          onChange={(v) => {
            setType(v)
            setLimit(PAGE)
          }}
          tabs={[
            { value: "all", label: "All" },
            { value: "inspection", label: "Inspections" },
            { value: "observation", label: "Observations" },
            { value: "medication", label: "Meds" },
          ]}
        />
      </div>
      {q.data?.notices.length ? <ApiNotices notices={q.data.notices} className="mx-6 mb-2 sm:mx-7" /> : null}
      {q.isPending ? (
        <PanelSkeleton lines={6} className="px-7" />
      ) : q.isError ? (
        <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn’t load the health record" />
      ) : entries.length === 0 ? (
        <EmptyState icon="search" title="No records yet" description="Nothing recorded for this filter." />
      ) : (
        <ol className="px-6 pt-3 pb-2 sm:px-7">
          {entries.map((e, i) => {
            const tile = tileOf(e)
            return (
              <li
                key={e.id}
                data-ref={e.refId}
                className={cn(
                  "grid grid-cols-[52px_40px_minmax(0,1fr)] gap-x-4 rounded-xl transition-colors sm:grid-cols-[64px_40px_minmax(0,1fr)]",
                  focus?.refId === e.refId && "bg-ai-soft"
                )}
              >
                <span className="pt-1.5 text-[14px] leading-5">
                  <span className="block font-semibold text-foreground">{fmtTime(e.at)}</span>
                  <span className="block text-[13px] text-muted-foreground">{dayLabel(e.at)}</span>
                </span>
                <span className="relative flex justify-center">
                  {i < entries.length - 1 ? <span className="absolute top-11 bottom-0 w-px bg-border-strong" aria-hidden /> : null}
                  <span
                    className={cn("mt-1 inline-flex size-10 items-center justify-center rounded-xl text-xs font-bold", tile.className)}
                    aria-hidden
                  >
                    {tile.code}
                  </span>
                </span>
                <div className="min-w-0 pt-1 pb-6">
                  <p className="text-[15px] font-semibold text-foreground">
                    {e.title}
                    {e.titleRef ? (
                      e.href ? (
                        <Link href={e.href} className="ml-1.5 text-[13px] font-medium text-link hover:underline">
                          {e.titleRef}
                        </Link>
                      ) : (
                        <span className="ml-1.5 text-[13px] font-medium text-muted-foreground">{e.titleRef}</span>
                      )
                    ) : null}
                  </p>
                  {e.detail ? <p className="mt-0.5 text-[15px] text-muted-foreground">{e.detail}</p> : null}
                  {e.media.length ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {e.media.map((m, idx) => (
                        <MediaThumb key={m.id} media={m} onClick={() => setViewer({ items: e.media, index: idx, title: animalLabel })} />
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      <div className="flex justify-center px-7 pb-7">
        {q.data && q.data.entries.length < q.data.total ? (
          <Button variant="outline" onClick={() => setLimit((l) => l + PAGE * 2)} loading={q.isFetching}>
            Load earlier
          </Button>
        ) : q.data && q.data.total > 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {q.data.total} record{q.data.total === 1 ? "" : "s"} this stay
          </p>
        ) : null}
      </div>
      <EvidenceViewer
        items={viewer.items}
        index={viewer.index}
        onIndexChange={(index) => setViewer((v) => ({ ...v, index }))}
        title={viewer.title}
      />
    </Panel>
  )
}

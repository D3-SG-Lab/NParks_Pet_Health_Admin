"use client"

import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"

import { AnimalAvatar } from "@/components/common/avatars"
import { EmptyState, PanelSkeleton, QueryError } from "@/components/common/states"
import { StatusDot } from "@/components/common/status-chip"
import { Panel } from "@/components/common/surfaces"
import { Button } from "@/components/ui/button"
import { usePermission } from "@/hooks/use-session"
import { fmtTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { listDueToday, type DueRow } from "@/services/medication"

import { RecordDoseDialog } from "./record-dose-dialog"

function overdueLabel(min: number) {
  return min >= 60 ? `${Math.floor(min / 60)} h overdue` : `${Math.max(1, min)} min overdue`
}

function Section({ label, tone, children }: { label: string; tone: "danger" | "ink" | "muted"; children: ReactNode }) {
  return (
    <section aria-label={label} className="space-y-3">
      <div className="flex items-center gap-4">
        <h2
          className={cn(
            "text-[15px] font-semibold",
            tone === "danger" ? "text-destructive" : tone === "ink" ? "text-foreground" : "text-muted-foreground"
          )}
        >
          {label}
        </h2>
        <span className="h-px flex-1 bg-border-strong" aria-hidden />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{children}</div>
    </section>
  )
}

function DoseCard({ row, canRecord, onRecord }: { row: DueRow; canRecord: boolean; onRecord: (row: DueRow) => void }) {
  const s = row.schedule
  const overdue = row.status === "overdue"
  const given = row.status === "recorded"
  const time = row.pendingTime ?? row.dueTime
  const when = overdue
    ? `Due ${time} · ${overdueLabel(row.overdueMinutes)}`
    : row.status === "partial"
      ? `Due ${time} · ${row.givenCount} of ${s.doseTimes.length} given`
      : given
        ? null
        : `Due ${time}`
  return (
    <Panel
      as="div"
      className={cn(
        "flex items-center gap-4 px-5 py-4",
        overdue && "border border-destructive-border shadow-none ring-4 ring-destructive-soft/60"
      )}
    >
      <AnimalAvatar name={row.animal.name} speciesId={row.animal.speciesId} />
      <div className="min-w-0 flex-1">
        <p className={cn("text-[15px] leading-5 font-semibold", given ? "text-foreground/80" : "text-foreground")}>
          {s.item} · {s.dose}
        </p>
        <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
          {row.animal.name} · {row.animal.kennelCode}
        </p>
        {when ? (
          <p className={cn("mt-0.5 text-[13px] tabular-nums", overdue ? "font-semibold text-destructive" : "text-muted-foreground")}>
            {when}
          </p>
        ) : null}
      </div>
      {given ? (
        <StatusDot tone="success" strong={false} className="shrink-0 text-[13px] font-medium">
          {[row.recordedBy, row.recordedAt ? fmtTime(row.recordedAt) : null].filter(Boolean).join(" ") || "Given"}
        </StatusDot>
      ) : canRecord ? (
        <Button
          size="sm"
          variant={overdue ? "default" : "outline"}
          className="shrink-0"
          aria-label={`Record dose · ${s.item} for ${row.animal.name}`}
          onClick={() => onRecord(row)}
        >
          Record
        </Button>
      ) : null}
    </Panel>
  )
}

export function DueTodayTab({ onAddSchedule }: { onAddSchedule?: () => void }) {
  const canRecord = usePermission("record")
  const [recordRow, setRecordRow] = useState<DueRow | null>(null)
  const q = useQuery({ queryKey: ["medication-due", "all"], queryFn: () => listDueToday("all") })
  const rows = q.data?.rows ?? []

  if (q.isError)
    return (
      <Panel>
        <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn’t load today’s doses" />
      </Panel>
    )
  if (q.isPending)
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Panel key={i}>
            <PanelSkeleton lines={2} />
          </Panel>
        ))}
      </div>
    )
  if (rows.length === 0)
    return (
      <Panel className="p-6">
        <EmptyState
          title="No medication due today"
          description="Add a schedule to start tracking doses."
          action={
            onAddSchedule ? (
              <Button variant="outline" size="sm" onClick={onAddSchedule}>
                Add schedule
              </Button>
            ) : undefined
          }
        />
      </Panel>
    )

  const overdue = rows.filter((r) => r.status === "overdue")
  const coming = rows.filter((r) => r.status === "due" || r.status === "partial")
  const given = rows.filter((r) => r.status === "recorded")
  const card = (r: DueRow) => <DoseCard key={r.schedule.id} row={r} canRecord={canRecord} onRecord={setRecordRow} />

  return (
    <div className="space-y-7">
      {overdue.length ? (
        <Section label="Overdue" tone="danger">
          {overdue.map(card)}
        </Section>
      ) : null}
      {coming.length ? (
        <Section label="Coming up" tone="ink">
          {coming.map(card)}
        </Section>
      ) : null}
      {given.length ? (
        <Section label="Given" tone="muted">
          {given.map(card)}
        </Section>
      ) : null}
      <RecordDoseDialog row={recordRow} onClose={() => setRecordRow(null)} />
    </div>
  )
}

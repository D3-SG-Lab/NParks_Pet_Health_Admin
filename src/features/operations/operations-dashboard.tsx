"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { ArrowRight, ChevronRight, Plus, UserPlus } from "lucide-react"

import { ApiNotices, DemoDataSummary } from "@/components/common/api-banners"
import { AnimalAvatar } from "@/components/common/avatars"
import { FilterChips } from "@/components/common/filters"
import { KpiCard } from "@/components/common/kpi-card"
import { EmptyState, QueryError } from "@/components/common/states"
import { StatusDot, type ChipTone } from "@/components/common/status-chip"
import { Panel, ProgressRing } from "@/components/common/surfaces"
import { GlobalSearch } from "@/components/layout/global-search"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { FollowUpDialog } from "@/features/cases/follow-up-dialog"
import { useNow } from "@/hooks/use-now"
import { usePermission, useUser } from "@/hooks/use-session"
import { currentSession, todayISO } from "@/lib/clock"
import { fmtTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { aiRoutingDemo, aiRoutingUnavailable, isApiMode } from "@/services/api/config"
import { getDashboard, type UnwellFilter, type UnwellRow } from "@/services/dashboard"
import { listDueToday } from "@/services/medication"
import { listReviewQueue, type QueueItem } from "@/services/observations"
import { format } from "date-fns"

type TodayFilter = Extract<UnwellFilter, "open" | "needs_review" | "assigned_to_me">

function greeting(at: Date | null): string {
  const h = at?.getHours() ?? 9
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"
}

/** "J. Tan" → "J. Tan"; "Jia Tan" → "Jia". */
function firstName(name: string): string {
  const first = name.split(/\s+/)[0] ?? name
  return first.endsWith(".") || first.length <= 2 ? name : first
}

/** Status word for a row: red when overdue, amber when due today / needs triage, grey otherwise. */
export function rowStatus(r: UnwellRow): { label: string; tone: ChipTone } {
  if (r.nextAction.tone === "danger") return { label: r.nextAction.label, tone: "danger" }
  if (r.status === "needs_review") return { label: "Needs triage", tone: "warning" }
  if (r.status === "abnormal") return { label: r.nextAction.label !== "—" ? r.nextAction.label : "Abnormal check", tone: "warning" }
  const label = r.nextAction.label === "—" ? "Monitoring" : r.nextAction.label.replace(/ · (\d{2}:\d{2})$/, " $1")
  const dueToday = r.nextAction.dueAt?.startsWith(todayISO())
  return { label, tone: dueToday ? "warning" : "neutral" }
}

/** Right-hand note of a review item: "32 min", "62% match", "AI offline". */
function reviewNote(item: QueueItem): string {
  if (item.aiUnavailable || item.observation.ai?.reviewReason === "unavailable") return "AI offline"
  const conf = item.observation.ai?.confidence ?? 0
  if (item.observation.ai?.reviewReason === "low_confidence" && conf > 0) return `${Math.round(conf * 100)}% match`
  const m = item.waitingMinutes
  return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`
}

/** Dark "Needs your review" card: count + the 3 oldest items the AI couldn't match. */
function ReviewCard({ items, total, loading }: { items: QueueItem[]; total: number; loading: boolean }) {
  return (
    <section
      aria-labelledby="needs-review-title"
      className="flex w-full min-w-0 flex-col rounded-2xl bg-primary p-6 text-primary-foreground shadow-[var(--shadow-card)] sm:p-7"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="needs-review-title" className="flex items-center gap-2.5 text-base font-semibold">
          <span className="size-2.5 rounded-full bg-[#f0a42b]" aria-hidden />
          Needs your review
        </h2>
        <span className="text-[13px] text-white/60">{aiRoutingDemo() ? "Demo AI data" : "AI couldn’t match these"}</span>
      </div>
      {loading ? (
        <Skeleton className="mt-4 h-14 w-12 bg-white/10" />
      ) : (
        <p className="mt-3 text-[56px] leading-[64px] font-bold tracking-[-0.02em] tabular-nums">{total}</p>
      )}
      <ul className="mt-4 space-y-2.5">
        {items.slice(0, 3).map((item) => (
          <li key={item.observation.id}>
            <Link
              href={`/review?id=${encodeURIComponent(item.observation.id)}`}
              className="flex items-center gap-3 rounded-xl bg-ink-panel px-4 py-3.5 text-[15px] transition-colors hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-white/30 focus-visible:outline-none"
            >
              <span className="min-w-0 flex-1 truncate">“{item.observation.text}”</span>
              <span className="shrink-0 text-[13px] text-white/60">{reviewNote(item)}</span>
            </Link>
          </li>
        ))}
        {!loading && total === 0 ? (
          <li className="rounded-xl bg-ink-panel px-4 py-3.5 text-[15px] text-white/70">Nothing waiting — you’re all caught up.</li>
        ) : null}
      </ul>
      <Link
        href="/review"
        className="mt-auto inline-flex items-center gap-2 self-start pt-5 text-[15px] font-semibold hover:underline focus-visible:underline focus-visible:outline-none"
      >
        Start reviewing <ArrowRight className="size-4" aria-hidden />
      </Link>
    </section>
  )
}

/** Small bar chart: arrivals of the animals in care over the last 7 days (today in ink). */
function ArrivalBars({ values }: { values: number[] }) {
  const max = Math.max(1, ...values)
  return (
    <span className="flex h-10 items-end gap-1" aria-hidden>
      {values.map((v, i) => (
        <span
          key={i}
          className={cn("w-2 rounded-full", i === values.length - 1 ? "bg-primary" : "bg-border-strong")}
          style={{ height: `${Math.max(30, (v / max) * 100)}%` }}
        />
      ))}
    </span>
  )
}

function UnwellList({
  rows,
  canAssign,
  onAssign,
}: {
  rows: UnwellRow[]
  canAssign: (r: UnwellRow) => boolean
  onAssign: (r: UnwellRow) => void
}) {
  return (
    <ul className="divide-y divide-border border-t border-border">
      {rows.map((r) => {
        const status = rowStatus(r)
        const href = r.caseId ? `/cases/${encodeURIComponent(r.caseId)}` : `/animals/${r.animal.id}`
        return (
          <li key={`${r.animal.id}-${r.caseId ?? "animal"}`} className="group relative">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-4 transition-colors hover:bg-subtle sm:px-7 md:grid-cols-[minmax(150px,1.1fr)_minmax(0,1.8fr)_minmax(150px,1.2fr)_110px_auto]">
              <Link href={href} className="flex min-w-0 items-center gap-3.5 after:absolute after:inset-0 focus-visible:outline-none">
                <AnimalAvatar name={r.animal.name} speciesId={r.animal.speciesId} />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-foreground">{r.animal.name}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">
                    {r.animal.kennelCode} · {r.speciesName}
                  </span>
                </span>
              </Link>
              <p className="col-span-2 line-clamp-2 text-[15px] text-foreground/80 md:col-span-1">{r.aiSummary}</p>
              <StatusDot tone={status.tone} className="col-span-2 md:col-span-1 [&>span:last-child]:truncate">
                <span className="truncate">{status.label}</span>
              </StatusDot>
              <span className="hidden truncate text-[13px] text-muted-foreground md:block">
                {r.assigneeId ? r.assigneeName : "Unassigned"}
              </span>
              <span className="relative z-10 col-start-2 row-start-1 flex items-center justify-end gap-1 md:col-start-auto md:row-start-auto">
                {canAssign(r) ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground opacity-100 hover:text-foreground md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
                    aria-label={`Assign follow-up for ${r.animal.name}`}
                    onClick={() => onAssign(r)}
                  >
                    <UserPlus className="size-4" />
                  </Button>
                ) : null}
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** Today (operations dashboard). */
export function OperationsDashboard() {
  const router = useRouter()
  const user = useUser()
  const now = useNow()
  const canCases = usePermission("cases")
  const canArrive = usePermission("arrival")
  // The review card needs the AI routing endpoints; hide it while they're switched off.
  const canTriage = usePermission("triage") && !aiRoutingUnavailable()
  const live = isApiMode()

  const q = useQuery({ queryKey: ["dashboard"], queryFn: getDashboard })
  const review = useQuery({ queryKey: ["review-queue", "oldest"], queryFn: () => listReviewQueue("oldest"), enabled: canTriage })
  const doses = useQuery({ queryKey: ["medication", "due", "all"], queryFn: () => listDueToday("all") })

  const [filter, setFilter] = useState<TodayFilter>("open")
  const [assignRow, setAssignRow] = useState<UnwellRow | null>(null)

  const rows = useMemo(() => (q.data?.rows ?? []).filter((r) => r.filters.includes(filter)), [q.data, filter])
  const count = (f: TodayFilter) => (q.data?.rows ?? []).filter((r) => r.filters.includes(f)).length
  const c = q.data?.counts
  const session = now ? currentSession(now) : "AM"
  // API mode: follow-ups live on cases (PATCH /cases/{id}), so rows without a case can't take one.
  const canAssign = (r: UnwellRow) => canCases && (!live || Boolean(r.caseId))
  const dueCount = doses.data?.counts.all
  const dueOverdue = doses.data?.counts.overdue ?? 0

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">
            {now ? `${format(now, "EEEE d MMM")} · ${session} session` : " "}
          </p>
          <h1 className="sm:text-page-title text-[28px] leading-9 font-bold tracking-[-0.02em]">
            {greeting(now)}, {firstName(user.name)}
          </h1>
        </div>
        <div className="flex w-full flex-col items-start gap-4 md:w-[400px]">
          <GlobalSearch />
          {canArrive ? (
            <Button asChild>
              <Link href="/animals/new">
                <Plus /> New arrival
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <DemoDataSummary />
      <ApiNotices notices={q.data?.notices} />

      {q.isError ? (
        <Panel>
          <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn’t load today’s overview" />
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)_minmax(0,1fr)]">
            {canTriage ? (
              <div className="min-w-0 sm:col-span-2 lg:col-span-1 lg:row-span-2 lg:flex">
                <ReviewCard items={review.data?.items ?? []} total={review.data?.items.length ?? 0} loading={review.isPending} />
              </div>
            ) : null}
            <KpiCard
              label="Active animals"
              loading={!c}
              value={c?.activeAnimals}
              visual={c ? <ArrivalBars values={c.arrivalsByDay} /> : null}
              sub={c ? `${c.arrivalsToday} arrival${c.arrivalsToday === 1 ? "" : "s"} today` : undefined}
              onClick={() => router.push("/animals")}
            />
            <KpiCard
              label={`${c?.session ?? session} inspections`}
              loading={!c}
              value={c?.sessionDone}
              of={c?.sessionTotal}
              visual={c ? <ProgressRing value={c.sessionTotal ? c.sessionDone / c.sessionTotal : 0} size={52} /> : null}
              sub={c ? (c.sessionOverdue ? `${c.sessionOverdue} overdue` : `${c.checksDue} still due today`) : undefined}
              tone={c?.sessionOverdue ? "danger" : "default"}
              onClick={() => router.push("/inspections")}
            />
            <KpiCard
              label="Open cases"
              loading={!c}
              value={c?.openCases}
              sub={
                c
                  ? c.followUpsOverdue
                    ? `${c.followUpsOverdue} follow-up${c.followUpsOverdue === 1 ? "" : "s"} overdue`
                    : `${c.casesUpdatedToday} updated today`
                  : undefined
              }
              tone={c?.followUpsOverdue ? "danger" : "default"}
              onClick={() => router.push("/cases")}
            />
            <KpiCard
              label="Doses due today"
              loading={doses.isPending}
              value={doses.isError ? "—" : dueCount}
              sub={doses.isError ? "Couldn’t load doses" : dueOverdue ? `${dueOverdue} overdue` : "None overdue"}
              tone={dueOverdue ? "danger" : "default"}
              onClick={() => router.push("/medication")}
            />
          </div>

          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-7">
              <h2 className="text-section">Unwell animals</h2>
              <FilterChips
                ariaLabel="Filter unwell animals"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "open", label: "All", count: count("open") },
                  { value: "needs_review", label: "Needs review", count: count("needs_review") },
                  { value: "assigned_to_me", label: "Mine" },
                ]}
              />
            </div>
            {q.isPending ? (
              <div className="space-y-4 border-t border-border px-7 py-5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-4">
                    <Skeleton className="size-10 rounded-[11px]" />
                    <Skeleton className="h-3 w-32" />
                    <Skeleton className="h-3 flex-1" />
                  </div>
                ))}
              </div>
            ) : rows.length === 0 ? (
              <div className="border-t border-border py-4">
                <EmptyState
                  title="All animals are well"
                  description={
                    filter === "open"
                      ? "No open cases or abnormal checks right now."
                      : `Nothing matches “${filter === "needs_review" ? "Needs review" : "Mine"}” right now.`
                  }
                  action={
                    filter !== "open" ? (
                      <Button variant="outline" size="sm" onClick={() => setFilter("open")}>
                        Clear filter
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <UnwellList rows={rows} canAssign={canAssign} onAssign={setAssignRow} />
            )}
            {q.data ? <p className="sr-only">Updated {fmtTime(q.data.updatedAt)}</p> : null}
          </Panel>
        </>
      )}

      {assignRow ? (
        <FollowUpDialog
          open={Boolean(assignRow)}
          onOpenChange={(o) => !o && setAssignRow(null)}
          mode="assign"
          animal={assignRow.animal}
          caseId={assignRow.caseId}
          defaultAssigneeId={assignRow.assigneeId}
        />
      ) : null}
    </div>
  )
}

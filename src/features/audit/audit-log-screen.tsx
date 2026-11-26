"use client"

import { useState } from "react"
import { useSearchParams } from "next/navigation"
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronRight, SlidersHorizontal, X } from "lucide-react"
import { toast } from "sonner"

import { MockDataBanner } from "@/components/common/api-banners"
import { UserAvatar } from "@/components/common/avatars"
import { SearchInput, Segmented } from "@/components/common/filters"
import { PageHeader } from "@/components/common/page-header"
import { EmptyState, PanelSkeleton, QueryError } from "@/components/common/states"
import { CountPill } from "@/components/common/status-chip"
import { Panel } from "@/components/common/surfaces"
import { DateTimePicker } from "@/components/forms/date-picker"
import { Field } from "@/components/forms/field"
import { RequirePermission } from "@/components/layout/require-permission"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useDebounced } from "@/hooks/use-debounced"
import { downloadCsv } from "@/lib/csv"
import { fmtDayHeading, fmtDayShort, fmtTime } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { cn } from "@/lib/utils"
import { exportAudit, getAuditEvent, getChainStatus, queryAudit, verifyAuditChain, type AuditQuery } from "@/services/audit"
import type { AuditEvent } from "@/types/domain"

import { AuditEventDetail } from "./audit-event-detail"
import { AUDIT_CSV_HEADERS, auditCsvRow } from "./audit-format"

interface Filters {
  animal: string
  caseId: string
  userId: string
  from: string
  to: string
  action: string
  sortDir: "asc" | "desc"
}

const EMPTY: Filters = { animal: "", caseId: "", userId: "all", from: "", to: "", action: "all", sortDir: "desc" }

function toQuery(f: Filters, search: string): AuditQuery {
  return {
    search: search.trim() || undefined,
    animal: f.animal.trim() || undefined,
    caseId: f.caseId.trim() || undefined,
    userId: f.userId,
    from: f.from || undefined,
    to: f.to || undefined,
    action: f.action,
    sortDir: f.sortDir,
  }
}

/** "14–21 Oct", "30 Sep–2 Oct", "From 14 Oct", "Until 21 Oct". */
function rangeLabel(from: string, to: string): string {
  if (from && to) {
    const [a, b] = [fmtDayShort(from), fmtDayShort(to)]
    if (a === b) return a
    if (from.slice(0, 7) === to.slice(0, 7)) return `${a.split(" ")[0]}–${b}`
    return `${a}–${b}`
  }
  return from ? `From ${fmtDayShort(from)}` : `Until ${fmtDayShort(to)}`
}

export function AuditLogScreen() {
  return (
    <RequirePermission permission="audit" page="Audit log">
      <AuditLog />
    </RequirePermission>
  )
}

/** Eyebrow: "● Hash chain verified 08:00" — click to re-run the verification. */
function ChainStatusLine() {
  const qc = useQueryClient()
  const { data, isPending } = useQuery({ queryKey: ["audit-chain"], queryFn: getChainStatus })
  const verify = useServiceMutation(verifyAuditChain, {
    onSuccess: (r) => {
      qc.setQueryData(["audit-chain"], r)
      if (r.ok) toast.success(`Hash chain verified · ${r.checked} events`)
      else toast.error(`Hash chain broken at ${r.brokenAt}`)
    },
  })
  if (isPending || !data) return <span className="text-muted-foreground">Verifying hash chain…</span>
  return (
    <button
      type="button"
      onClick={() => verify.mutate()}
      disabled={verify.isPending}
      title={data.ok ? `${data.checked} events checked · click to verify again` : `Broken at ${data.brokenAt} · click to verify again`}
      className={cn(
        "-mx-1 inline-flex items-center gap-2 rounded-md px-1 font-semibold hover:underline focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none disabled:opacity-60",
        data.ok ? "text-success" : "text-destructive"
      )}
    >
      <span className="size-2 rounded-full bg-current" aria-hidden />
      {verify.isPending ? "Verifying hash chain…" : data.ok ? `Hash chain verified ${fmtTime(data.verifiedAt)}` : "Hash chain broken"}
    </button>
  )
}

function UserTile({ e }: { e: AuditEvent }) {
  if (!e.userId)
    return (
      <span
        aria-hidden
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-muted text-[11px] font-bold text-foreground/85"
      >
        AI
      </span>
    )
  return <UserAvatar name={e.userName} size="sm" />
}

function EventRow({ e, onOpen }: { e: AuditEvent; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${fmtTime(e.at)} · ${e.userName} · ${e.action} · ${e.entityLabel}`}
        className="grid w-full grid-cols-[48px_minmax(0,1fr)_16px] items-center gap-x-4 gap-y-1 rounded-xl px-3 py-3 text-left transition-colors hover:bg-subtle focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none md:grid-cols-[56px_minmax(0,1.2fr)_minmax(0,1.1fr)_minmax(0,1fr)_16px] md:py-3.5"
      >
        <span className="text-[15px] text-muted-foreground tabular-nums">{fmtTime(e.at)}</span>
        <span className="flex min-w-0 items-center gap-3">
          <UserTile e={e} />
          <span className="min-w-0 truncate text-[15px]">
            <span className="font-semibold text-foreground">{e.userId ? e.userName : "AI worker"}</span>{" "}
            <span className="text-[13px] text-muted-foreground">{e.userId ? e.userRole : "System"}</span>
          </span>
        </span>
        <ChevronRight className="col-start-3 row-span-2 size-4 text-muted-foreground md:col-start-5 md:row-span-1" aria-hidden />
        <span className="col-start-2 row-start-2 min-w-0 truncate text-[15px] text-foreground md:col-start-3 md:row-start-1">
          {e.action}
          <span className="text-muted-foreground md:hidden"> · {e.entityLabel}</span>
        </span>
        <span className="hidden min-w-0 truncate text-[15px] text-muted-foreground md:col-start-4 md:row-start-1 md:block">
          {e.entityLabel}
        </span>
      </button>
    </li>
  )
}

function AuditLog() {
  const params = useSearchParams()
  const [search, setSearch] = useState("")
  const [applied, setApplied] = useState<Filters>(EMPTY)
  const [draft, setDraft] = useState<Filters>(EMPTY)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(() => params.get("event"))
  const [detailOpen, setDetailOpen] = useState(() => Boolean(params.get("event")))
  const debounced = useDebounced(search)

  const query = toQuery(applied, debounced)
  const { data, error, isPending, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["audit", query],
    queryFn: ({ pageParam }) => queryAudit({ ...query, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
  })
  const first = data?.pages[0]
  const events = data?.pages.flatMap((p) => p.events) ?? []

  const inList = events.find((e) => e.id === selectedId)
  const { data: fetched } = useQuery({
    queryKey: ["audit-event", selectedId],
    queryFn: () => getAuditEvent(selectedId as string),
    enabled: Boolean(selectedId) && !inList,
  })
  const selected = inList ?? fetched ?? null

  const exportMutation = useServiceMutation(() => exportAudit(toQuery(applied, debounced)), {
    onSuccess: (rows) => {
      downloadCsv(`audit-log-${new Date().toISOString().slice(0, 10)}`, AUDIT_CSV_HEADERS, rows.map(auditCsvRow))
      toast.success(`Exported ${rows.length} rows · export recorded in the audit log`)
    },
  })

  const userName = (id: string) => (id === "system" ? "AI worker / System" : (first?.users.find((u) => u.id === id)?.name ?? id))

  const chips: { key: string; label: string; clear: Partial<Filters> }[] = []
  if (applied.caseId.trim()) chips.push({ key: "case", label: `Case ${applied.caseId.trim()}`, clear: { caseId: "" } })
  if (applied.animal.trim()) chips.push({ key: "animal", label: `Animal ${applied.animal.trim()}`, clear: { animal: "" } })
  if (applied.userId !== "all") chips.push({ key: "user", label: userName(applied.userId), clear: { userId: "all" } })
  if (applied.action !== "all") chips.push({ key: "action", label: applied.action, clear: { action: "all" } })
  if (applied.from || applied.to) chips.push({ key: "range", label: rangeLabel(applied.from, applied.to), clear: { from: "", to: "" } })

  const removeChip = (clear: Partial<Filters>) => setApplied((f) => ({ ...f, ...clear }))
  const clearAll = () => {
    setApplied(EMPTY)
    setSearch("")
  }

  const openFilters = () => {
    setDraft(applied)
    setFiltersOpen(true)
  }
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const invalidRange = Boolean(draft.from && draft.to && draft.from > draft.to)

  const openEvent = (id: string) => {
    setSelectedId(id)
    setDetailOpen(true)
  }

  if (error && !data) return <QueryError error={error} onRetry={() => refetch()} title="Couldn’t load the audit log" />

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={<ChainStatusLine />}
        title="Audit log"
        actions={
          <Button variant="outline" size="lg" onClick={() => exportMutation.mutate()} loading={exportMutation.isPending}>
            Export CSV
          </Button>
        }
      />
      <MockDataBanner what="The audit log" />

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput className="w-full sm:w-[400px]" value={search} onChange={setSearch} placeholder="Animal, case or user" />
        <Button variant="outline" size="lg" onClick={openFilters} aria-label={`Filters${chips.length ? ` · ${chips.length} active` : ""}`}>
          <SlidersHorizontal className="sm:hidden" aria-hidden />
          Filters
          {chips.length ? (
            <CountPill tone="primary" className="h-6 min-w-6 bg-info-soft text-link">
              {chips.length}
            </CountPill>
          ) : null}
        </Button>
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => removeChip(c.clear)}
            aria-label={`Remove filter ${c.label}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-foreground hover:bg-card focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none"
          >
            {c.label}
            <X className="size-3.5" aria-hidden />
          </button>
        ))}
      </div>

      <Panel className="px-4 pt-5 pb-2 sm:px-5">
        {isPending ? (
          <PanelSkeleton lines={8} className="p-2" />
        ) : events.length === 0 ? (
          <EmptyState
            icon="search"
            title="No events match"
            description="Try widening the date range or clearing filters."
            action={
              <Button variant="outline" size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            {groupByDay(events).map(([day, rows]) => (
              <section key={day} aria-label={fmtDayHeading(day)}>
                <h2 className="px-3 pb-1 text-[13px] font-semibold text-muted-foreground">{fmtDayHeading(day)}</h2>
                <ul>
                  {rows.map((e) => (
                    <EventRow key={e.id} e={e} onOpen={() => openEvent(e.id)} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 px-3 py-4 text-[13px] text-muted-foreground">
          <span>{first ? `${first.total} event${first.total === 1 ? "" : "s"}` : "—"}</span>
          {hasNextPage ? (
            <Button variant="outline" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
              Load more
            </Button>
          ) : null}
        </div>
      </Panel>

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="right" className="w-full gap-0 sm:max-w-[440px]">
          <form
            className="flex h-full flex-col"
            onSubmit={(e) => {
              e.preventDefault()
              if (invalidRange) return
              setApplied(draft)
              setFiltersOpen(false)
            }}
            aria-label="Audit filters"
          >
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription className="sr-only">Narrow the audit log by animal, case, user, action and date</SheetDescription>
            </SheetHeader>
            <div className="thin-scroll flex-1 space-y-5 overflow-y-auto px-7 py-5">
              <Field label="Case" htmlFor="audit-case">
                <Input id="audit-case" placeholder="e.g. C-0142" value={draft.caseId} onChange={(e) => set("caseId", e.target.value)} />
              </Field>
              <Field label="Animal" htmlFor="audit-animal">
                <Input
                  id="audit-animal"
                  placeholder="Kennel or name"
                  value={draft.animal}
                  onChange={(e) => set("animal", e.target.value)}
                />
              </Field>
              <Field label="User" htmlFor="audit-user">
                <Select value={draft.userId} onValueChange={(v) => set("userId", v)}>
                  <SelectTrigger id="audit-user" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any user</SelectItem>
                    <SelectItem value="system">AI worker / System</SelectItem>
                    {first?.users.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Action" htmlFor="audit-action">
                <Select value={draft.action} onValueChange={(v) => set("action", v)}>
                  <SelectTrigger id="audit-action" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All actions</SelectItem>
                    {first?.actions.map((a) => (
                      <SelectItem key={a} value={a}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="From">
                <DateTimePicker value={draft.from} onChange={(v) => set("from", v)} ariaLabel="From" />
              </Field>
              <Field label="To" error={invalidRange ? "“To” must be after “From”." : undefined}>
                <DateTimePicker value={draft.to} onChange={(v) => set("to", v)} invalid={invalidRange} ariaLabel="To" />
              </Field>
              <Field label="Order">
                <Segmented
                  ariaLabel="Order"
                  className="w-full"
                  value={draft.sortDir}
                  onChange={(v) => set("sortDir", v)}
                  options={[
                    { value: "desc", label: "Newest first" },
                    { value: "asc", label: "Oldest first" },
                  ]}
                />
              </Field>
            </div>
            <SheetFooter className="flex-row justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={() => setDraft(EMPTY)}>
                Clear all
              </Button>
              <Button type="submit" disabled={invalidRange}>
                Show events
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent side="right" className="w-full gap-0 sm:max-w-[480px]">
          <SheetHeader>
            <SheetTitle>{selected?.action ?? "Event"}</SheetTitle>
            <SheetDescription>{selected?.id ?? ""}</SheetDescription>
          </SheetHeader>
          <div className="thin-scroll flex-1 overflow-y-auto px-7 pt-4 pb-7">
            {selected ? <AuditEventDetail event={selected} /> : <PanelSkeleton lines={5} className="p-0" />}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

function groupByDay(events: AuditEvent[]): [string, AuditEvent[]][] {
  const out: [string, AuditEvent[]][] = []
  for (const e of events) {
    const day = e.at.slice(0, 10)
    const last = out.at(-1)
    if (last && last[0] === day) last[1].push(e)
    else out.push([day, [e]])
  }
  return out
}

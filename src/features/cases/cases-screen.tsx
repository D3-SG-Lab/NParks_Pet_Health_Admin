"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { Download, MoreHorizontal } from "lucide-react"
import { toast } from "sonner"

import { ApiNotices, DemoDataBanner } from "@/components/common/api-banners"
import { AnimalAvatar } from "@/components/common/avatars"
import { PageTabs, SearchInput } from "@/components/common/filters"
import { PageHeader } from "@/components/common/page-header"
import { EmptyState, QueryError } from "@/components/common/states"
import { KennelCode, StatusChip } from "@/components/common/status-chip"
import { Panel } from "@/components/common/surfaces"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { useDebounced } from "@/hooks/use-debounced"
import { todayISO } from "@/lib/clock"
import { downloadCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { fmtDateTime, fmtRelative } from "@/lib/format"
import { CASE_STATUS } from "@/lib/status"
import { listCases, recordCaseExport, type CaseFilter, type CaseListItem } from "@/services/cases"

type View = Extract<CaseFilter, "open" | "needs_review" | "assigned_to_me" | "closed">

/** Tag on a case card: overdue follow-ups win, then review, then the case status. */
export function caseTag(i: CaseListItem): { label: string; tone: "danger" | "warning" | "info" | "neutral" } {
  if (i.case.status === "closed") return { label: "Closed", tone: "neutral" }
  if ((i.overdueFollowUps ?? 0) > 0 || i.nextAction.tone === "danger") return { label: "Follow-up overdue", tone: "danger" }
  if (i.case.status === "needs_review") return { label: "Needs review", tone: "warning" }
  return { label: "Open", tone: "info" }
}

function CaseCard({ item }: { item: CaseListItem }) {
  const tag = caseTag(item)
  const c = item.case
  return (
    <Link
      href={`/cases/${encodeURIComponent(c.id)}`}
      className="flex flex-col rounded-2xl bg-card p-6 shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-raised)] focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none"
    >
      <div className="flex items-center justify-between gap-3">
        <StatusChip tone={tag.tone}>{tag.label}</StatusChip>
        <span className="text-[13px] text-muted-foreground">{fmtRelative(c.updatedAt)}</span>
      </div>
      <h2 className="mt-4 line-clamp-2 text-lg leading-6 font-semibold text-foreground">{c.title}</h2>
      <p className="mt-1 text-[13px] text-muted-foreground">{c.id}</p>
      <div className="[margin-top:max(1rem,auto)] mt-auto flex items-center gap-2.5 border-t border-border pt-4">
        <AnimalAvatar name={item.animal.name} speciesId={item.animal.speciesId} size="sm" />
        <span className="truncate text-[15px] font-semibold">{item.animal.name}</span>
        <KennelCode code={item.animal.kennelCode} />
        <span className={`ml-auto shrink-0 truncate text-[13px] ${c.assigneeId ? "text-muted-foreground" : "font-semibold text-warning"}`}>
          {c.assigneeId ? item.assigneeName : "Unassigned"}
        </span>
      </div>
    </Link>
  )
}

/** Cases: pill tabs + search, card grid. `?id=` links from older views open the case page. */
export function CasesScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const legacyId = params.get("id")
  const [view, setView] = useState<View>("open")
  const [search, setSearch] = useState("")
  const q = useDebounced(search, 200)

  useEffect(() => {
    if (legacyId) router.replace(`/cases/${encodeURIComponent(legacyId)}`)
  }, [legacyId, router])

  const list = useQuery({ queryKey: ["cases", view, q], queryFn: () => listCases({ filter: view, search: q }) })
  const items = list.data?.items
  const counts = list.data?.counts

  const exportCsv = async () => {
    if (!items?.length) {
      toast.info("No cases to export with the current filter.")
      return
    }
    downloadCsv(
      `health-cases-${todayISO()}`,
      ["Case", "Status", "Title", "Kennel", "Animal", "Species", "Assigned to", "Opened", "Updated", "Observations", "Next action"],
      items.map((i) => [
        i.case.id,
        CASE_STATUS[i.case.status].label,
        i.case.title,
        i.animal.kennelCode,
        i.animal.name,
        i.speciesName,
        i.case.assigneeId ? i.assigneeName : "Unassigned",
        fmtDateTime(i.case.openedAt),
        fmtDateTime(i.case.updatedAt),
        i.observationCount,
        i.nextAction.label,
      ])
    )
    try {
      await recordCaseExport(
        items.map((i) => i.case.id),
        "CSV"
      )
      toast.success(`Exported ${items.length} case${items.length === 1 ? "" : "s"}`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={counts ? `${counts.open} open · ${counts.needs_review} need review` : " "}
        title="Cases"
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="More actions">
                <MoreHorizontal className="size-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={() => void exportCsv()} disabled={list.isPending}>
                <Download /> Export CSV
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <PageTabs
          value={view}
          onChange={setView}
          tabs={[
            { value: "open", label: "Open", count: counts?.open },
            { value: "needs_review", label: "Needs review", count: counts?.needs_review },
            { value: "assigned_to_me", label: "Mine" },
            { value: "closed", label: "Closed" },
          ]}
        />
        <SearchInput
          className="w-full lg:w-[400px]"
          value={search}
          onChange={setSearch}
          placeholder="Animal, kennel or case no."
          shortcut
        />
      </div>
      <DemoDataBanner area="cases" />
      <ApiNotices notices={list.data?.notices} />

      {list.isError ? (
        <Panel>
          <QueryError error={list.error} onRetry={() => void list.refetch()} title="Couldn’t load cases" />
        </Panel>
      ) : list.isPending ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Panel key={i} className="space-y-4 p-6">
              <Skeleton className="h-6 w-28 rounded-full" />
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-8 w-full" />
            </Panel>
          ))}
        </div>
      ) : !items?.length ? (
        <Panel className="py-6">
          <EmptyState
            icon={search ? "search" : "check"}
            title={search ? "No cases match" : view === "closed" ? "No closed cases" : "No cases here"}
            description={
              search
                ? "Try a different animal, kennel or case number."
                : view === "assigned_to_me"
                  ? "Nothing is assigned to you right now."
                  : undefined
            }
            action={
              search ? (
                <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                  Clear search
                </Button>
              ) : undefined
            }
          />
        </Panel>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {items.map((i) => (
            <CaseCard key={i.case.id} item={i} />
          ))}
        </div>
      )}
    </div>
  )
}

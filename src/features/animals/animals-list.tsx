"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ChevronRight, Download, MoreHorizontal, Plus, Printer } from "lucide-react"

import { ApiNotices } from "@/components/common/api-banners"
import { AnimalAvatar } from "@/components/common/avatars"
import { PageTabs, SearchInput } from "@/components/common/filters"
import { PageHeader } from "@/components/common/page-header"
import { EmptyState, QueryError } from "@/components/common/states"
import { KennelCode, StatusDot } from "@/components/common/status-chip"
import { Panel, ProgressBar } from "@/components/common/surfaces"
import {
  Pagination,
  rangeLabel,
  SortTh,
  Table,
  TableFooter,
  TableMessageRow,
  TableScroll,
  TableSkeletonRows,
  Td,
  Th,
  THead,
  Tr,
  type SortDir,
} from "@/components/tables/data-table"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useDebounced } from "@/hooks/use-debounced"
import { usePermission } from "@/hooks/use-session"
import { currentSession } from "@/lib/clock"
import { downloadCsv } from "@/lib/csv"
import { fmtDate, fmtDayMonth } from "@/lib/format"
import { ANIMAL_STATUS } from "@/lib/status"
import { cn } from "@/lib/utils"
import { isApiMode } from "@/services/api/config"
import { listAnimals, recordAnimalExport, type AnimalRow, type AnimalSortKey, type AnimalTab } from "@/services/animals"

import { animalMeta } from "./animal-bits"

const COLS = 7

type View = "active" | "unwell" | "arriving" | "released"

const VIEW_PARAMS: Record<View, { tab: AnimalTab; chip: "all" | "unwell" }> = {
  active: { tab: "active", chip: "all" },
  unwell: { tab: "active", chip: "unwell" },
  arriving: { tab: "arriving", chip: "all" },
  released: { tab: "released", chip: "all" },
}

/** "Today" column: the most urgent check state ("AM overdue" red, "PM due" grey). */
export function todayCheck(r: AnimalRow): { label: string; tone: "danger" | "warning" | "muted" } {
  if (r.animal.stayStatus === "released") return { label: "—", tone: "muted" }
  const checks = [r.am, r.pm]
  const overdue = checks.find((c) => c.state === "overdue")
  if (overdue) return { label: `${overdue.session} overdue`, tone: "danger" }
  const abnormal = checks.find((c) => c.state === "abnormal")
  const session = currentSession()
  const order = session === "AM" ? checks : [r.pm]
  const due = order.find((c) => c.state === "due")
  if (due) return { label: `${due.session} due`, tone: "muted" }
  if (abnormal) return { label: `${abnormal.session} abnormal`, tone: "warning" }
  if (checks.every((c) => c.state === "not_applicable")) return { label: "Exam due", tone: "muted" }
  return { label: "Done", tone: "muted" }
}

/** Animals list. */
export function AnimalsList() {
  const router = useRouter()
  const canArrive = usePermission("arrival")
  const [view, setView] = useState<View>("active")
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<{ key: AnimalSortKey; dir: SortDir }>({ key: "kennel", dir: "asc" })
  const [page, setPage] = useState(1)
  const debounced = useDebounced(search, 200)

  const params = { ...VIEW_PARAMS[view], search: debounced, block: "all", species: "all", sort, page }
  const q = useQuery({ queryKey: ["animals", params], queryFn: () => listAnimals(params), placeholderData: keepPreviousData })
  // Unwell count is the chip count inside the Active tab.
  const activeCounts = useQuery({
    queryKey: ["animals", "counts", debounced],
    queryFn: () => listAnimals({ tab: "active", chip: "all", search: debounced, pageSize: 1 }),
    placeholderData: keepPreviousData,
  })

  const resetting =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setPage(1)
    }

  const data = q.data
  const tabCounts = data?.tabCounts
  const blocks = Array.from(new Set((activeCounts.data?.allRows ?? []).map((r) => r.animal.kennelCode.split("-")[0])))
    .filter(Boolean)
    .sort()

  const exportCsv = () => {
    if (!data) return
    downloadCsv(
      `animals-${view}`,
      ["Kennel", "Animal", "Species", "Sex", "Microchip", "Origin", "Arrival", "Release", "Stay day", "Status"],
      data.allRows.map((r) => [
        r.animal.kennelCode,
        r.animal.name,
        r.speciesName,
        r.animal.sex,
        r.animal.microchip,
        r.animal.origin,
        fmtDate(r.animal.arrivalDate),
        fmtDate(r.animal.releaseDate),
        `${r.stay.day}/${r.stay.total}`,
        ANIMAL_STATUS[r.status].label,
      ])
    )
    void recordAnimalExport(null, `CSV · ${data.allRows.length} rows`, data.allRows.length)
  }

  const printList = () => {
    void recordAnimalExport(null, "Kennel list · print", data?.allRows.length ?? 0)
    window.print()
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          tabCounts
            ? `${tabCounts.active} active stay${tabCounts.active === 1 ? "" : "s"}${blocks.length ? ` · ${blocks.length > 1 ? `${blocks[0]}–${blocks.at(-1)}` : blocks[0]}` : ""}`
            : " "
        }
        title="Animals"
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <MoreHorizontal className="size-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={exportCsv} disabled={!data || data.total === 0}>
                  <Download /> Export CSV
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={printList} disabled={!data || data.total === 0}>
                  <Printer /> Print kennel list
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {canArrive ? (
              <Button asChild>
                <Link href="/animals/new">
                  <Plus /> New arrival
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <PageTabs
          value={view}
          onChange={resetting(setView)}
          tabs={[
            { value: "active", label: "Active", count: tabCounts?.active },
            { value: "unwell", label: "Unwell", count: activeCounts.data?.chipCounts.unwell },
            { value: "arriving", label: "Arriving", count: tabCounts?.arriving },
            { value: "released", label: "Released" },
          ]}
        />
        <SearchInput
          className="w-full lg:w-[380px]"
          value={search}
          onChange={resetting(setSearch)}
          placeholder={isApiMode() ? "Name or microchip" : "Kennel, name or microchip"}
          shortcut
        />
      </div>

      <ApiNotices notices={data?.notices} />

      <Panel className="overflow-hidden">
        <TableScroll>
          <Table className="min-w-[860px]">
            <THead>
              <tr>
                <SortTh label="Animal" sortKey="name" sort={sort} onSort={resetting(setSort)} />
                <SortTh label="Kennel" sortKey="kennel" sort={sort} onSort={resetting(setSort)} />
                <SortTh label="Status" sortKey="status" sort={sort} onSort={resetting(setSort)} />
                <SortTh label="Stay" sortKey="stay" sort={sort} onSort={resetting(setSort)} />
                <Th>Today</Th>
                <SortTh label="Release" sortKey="release" sort={sort} onSort={resetting(setSort)} />
                <Th>
                  <span className="sr-only">Open</span>
                </Th>
              </tr>
            </THead>
            <tbody className={cn(q.isFetching && q.isPlaceholderData && "opacity-60")}>
              {q.isPending ? (
                <TableSkeletonRows cols={COLS} rows={8} />
              ) : q.isError ? (
                <TableMessageRow cols={COLS}>
                  <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn’t load animals" />
                </TableMessageRow>
              ) : data && data.rows.length === 0 ? (
                <TableMessageRow cols={COLS}>
                  <EmptyState
                    icon={search ? "search" : "check"}
                    title={search ? "No animals match" : view === "unwell" ? "All animals are well" : "No animals here"}
                    description={search ? "Try a different kennel code, name or microchip." : undefined}
                    action={
                      search ? (
                        <Button variant="outline" size="sm" onClick={() => resetting(setSearch)("")}>
                          Clear search
                        </Button>
                      ) : undefined
                    }
                  />
                </TableMessageRow>
              ) : (
                data?.rows.map((r) => {
                  const st = ANIMAL_STATUS[r.status]
                  const check = todayCheck(r)
                  return (
                    <Tr key={r.animal.id} onClick={() => router.push(`/animals/${r.animal.id}`)}>
                      <Td>
                        <div className="flex items-center gap-3.5">
                          <AnimalAvatar name={r.animal.name} speciesId={r.animal.speciesId} />
                          <div className="min-w-0">
                            <Link
                              href={`/animals/${r.animal.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-semibold text-foreground hover:underline focus-visible:underline focus-visible:outline-none"
                            >
                              {r.animal.name}
                            </Link>
                            <p className="text-[13px] text-muted-foreground">{animalMeta(r.animal, r.speciesName)}</p>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <KennelCode code={r.animal.kennelCode} />
                      </Td>
                      <Td>
                        <StatusDot tone={st.tone === "abnormal" ? "warning" : st.tone}>{st.label}</StatusDot>
                      </Td>
                      <Td className="min-w-[180px]">
                        {r.animal.stayStatus === "released" ? (
                          <span className="text-[13px] text-muted-foreground">
                            Released {r.animal.releasedAt ? fmtDayMonth(r.animal.releasedAt) : ""}
                          </span>
                        ) : (
                          <div className="max-w-[200px]">
                            <p className="text-[13px] text-foreground/80">
                              {r.animal.releaseDate ? `Day ${r.stay.day} of ${r.stay.total}` : `Day ${r.stay.day}`}
                            </p>
                            {r.animal.releaseDate ? <ProgressBar value={r.stay.ratio} className="mt-1.5" /> : null}
                          </div>
                        )}
                      </Td>
                      <Td
                        className={cn(
                          "whitespace-nowrap",
                          check.tone === "danger"
                            ? "font-semibold text-destructive"
                            : check.tone === "warning"
                              ? "font-semibold text-warning"
                              : "text-muted-foreground"
                        )}
                      >
                        {check.label}
                      </Td>
                      <Td className="font-semibold whitespace-nowrap tabular-nums">{fmtDayMonth(r.animal.releaseDate)}</Td>
                      <Td align="right" className="w-12">
                        <ChevronRight className="ml-auto size-4 text-muted-foreground" aria-hidden />
                      </Td>
                    </Tr>
                  )
                })
              )}
            </tbody>
          </Table>
        </TableScroll>
        <TableFooter>
          <span>{data ? rangeLabel(data.page, data.pageSize, data.total) : "Loading…"}</span>
          {data ? <Pagination page={data.page} pages={Math.max(1, Math.ceil(data.total / data.pageSize))} onPage={setPage} /> : null}
        </TableFooter>
      </Panel>
    </div>
  )
}

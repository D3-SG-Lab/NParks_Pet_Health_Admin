"use client"

import Link from "next/link"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Ellipsis, Pencil, Square } from "lucide-react"

import { AnimalAvatar } from "@/components/common/avatars"
import { ConfirmDialog } from "@/components/common/confirm-dialog"
import { FilterChips, SearchInput } from "@/components/common/filters"
import { EmptyState, QueryError } from "@/components/common/states"
import { StatusDot, type ChipTone } from "@/components/common/status-chip"
import { Panel } from "@/components/common/surfaces"
import { Field } from "@/components/forms/field"
import {
  Pagination,
  rangeLabel,
  Table,
  TableFooter,
  TableMessageRow,
  TableScroll,
  TableSkeletonRows,
  Td,
  Th,
  THead,
  Tr,
} from "@/components/tables/data-table"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Textarea } from "@/components/ui/textarea"
import { useDebounced } from "@/hooks/use-debounced"
import { usePermission } from "@/hooks/use-session"
import { fmtDayMonth } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { listSchedules, stopSchedule, type ScheduleRow } from "@/services/medication"

const PAGE = 10
type StateFilter = ScheduleRow["state"] | "all"

const STATE: Record<ScheduleRow["state"], { label: string; tone: ChipTone }> = {
  active: { label: "Active", tone: "success" },
  upcoming: { label: "Upcoming", tone: "neutral" },
  ended: { label: "Ended", tone: "neutral" },
  stopped: { label: "Stopped", tone: "neutral" },
}

export function SchedulesTab({ onEdit }: { onEdit: (row: ScheduleRow) => void }) {
  const canRecord = usePermission("record")
  const [search, setSearch] = useState("")
  const [state, setState] = useState<StateFilter>("all")
  const [page, setPage] = useState(1)
  const [stopping, setStopping] = useState<ScheduleRow | null>(null)
  const [reason, setReason] = useState("")
  const debounced = useDebounced(search)

  const q = useQuery({ queryKey: ["medication-schedules", debounced, state], queryFn: () => listSchedules({ search: debounced, state }) })
  const rows = q.data ?? []
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const current = Math.min(page, pages)
  const visible = rows.slice((current - 1) * PAGE, current * PAGE)

  const stop = useServiceMutation(() => stopSchedule(stopping!.schedule.id, reason), {
    success: () => `Stopped ${stopping?.schedule.item} for ${stopping?.animal.name}`,
    onSuccess: () => {
      setStopping(null)
      setReason("")
    },
  })

  return (
    <Panel className="overflow-hidden">
      <div className="flex flex-col gap-3 p-4 sm:p-5 lg:flex-row lg:items-center">
        <FilterChips
          ariaLabel="Schedule state"
          value={state}
          onChange={(v) => {
            setState(v)
            setPage(1)
          }}
          options={[
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "upcoming", label: "Upcoming" },
            { value: "ended", label: "Ended" },
            { value: "stopped", label: "Stopped" },
          ]}
        />
        <SearchInput
          className="lg:ml-auto lg:w-[300px]"
          value={search}
          onChange={(v) => {
            setSearch(v)
            setPage(1)
          }}
          placeholder="Animal, kennel or item"
        />
      </div>
      {q.isError ? (
        <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn’t load schedules" />
      ) : (
        <TableScroll>
          <Table className="min-w-[860px]">
            <THead>
              <tr>
                <Th className="text-left">Animal</Th>
                <Th className="text-left">Item &amp; dose</Th>
                <Th className="text-left">Frequency</Th>
                <Th className="text-left">Period</Th>
                <Th className="text-left">Linked case</Th>
                <Th className="text-left">State</Th>
                <Th align="right">Actions</Th>
              </tr>
            </THead>
            <tbody>
              {q.isPending ? (
                <TableSkeletonRows cols={7} rows={6} />
              ) : visible.length === 0 ? (
                <TableMessageRow cols={7}>
                  <EmptyState icon="search" title="No schedules match" description="Try another search or state." />
                </TableMessageRow>
              ) : (
                visible.map((r) => {
                  const editable = canRecord && (r.state === "active" || r.state === "upcoming")
                  return (
                    <Tr key={r.schedule.id}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <AnimalAvatar name={r.animal.name} speciesId={r.animal.speciesId} />
                          <div>
                            <p className="font-semibold">{r.animal.name}</p>
                            <p className="text-xs text-muted-foreground">{r.animal.kennelCode}</p>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <p className="font-semibold">{r.schedule.item}</p>
                        <p className="text-xs text-muted-foreground">
                          {r.schedule.dose} · {r.schedule.route}
                          {r.schedule.site ? ` · ${r.schedule.site}` : ""}
                        </p>
                      </Td>
                      <Td>
                        <p>{r.frequency}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">{r.schedule.doseTimes.join(" · ")}</p>
                      </Td>
                      <Td className="whitespace-nowrap">
                        {fmtDayMonth(r.schedule.startDate)}–{fmtDayMonth(r.schedule.endDate)}
                      </Td>
                      <Td>
                        {r.schedule.caseId ? (
                          <Link href={`/cases?id=${r.schedule.caseId}`} className="text-[13px] font-semibold text-link hover:underline">
                            {r.schedule.caseId}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </Td>
                      <Td>
                        <StatusDot tone={STATE[r.state].tone} strong={false}>
                          {STATE[r.state].label}
                        </StatusDot>
                      </Td>
                      <Td align="right">
                        {editable ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${r.schedule.item} · ${r.animal.name}`}>
                                <Ellipsis />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              <DropdownMenuItem onSelect={() => onEdit(r)}>
                                <Pencil /> Edit schedule
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onSelect={() => setStopping(r)}>
                                <Square /> Stop schedule…
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : (
                          <span className="text-[13px] text-muted-foreground">by {r.createdByName}</span>
                        )}
                      </Td>
                    </Tr>
                  )
                })
              )}
            </tbody>
          </Table>
        </TableScroll>
      )}
      <TableFooter>
        <span>{rangeLabel(current, PAGE, rows.length, "schedules")}</span>
        <Pagination page={current} pages={pages} onPage={setPage} />
      </TableFooter>

      <ConfirmDialog
        open={Boolean(stopping)}
        onOpenChange={(o) => {
          if (!o) {
            setStopping(null)
            setReason("")
          }
        }}
        title={`Stop ${stopping?.schedule.item ?? "schedule"}?`}
        description={
          stopping
            ? `${stopping.animal.kennelCode} ${stopping.animal.name} · no further doses will be due. Recorded doses are kept and the change is audited.`
            : undefined
        }
        confirmLabel="Stop schedule"
        destructive
        icon={<Square className="size-5" />}
        loading={stop.isPending}
        onConfirm={() => stop.mutate()}
      >
        <Field label="Reason" htmlFor="stop-reason" hint="Optional — e.g. course completed early, vet instruction">
          <Textarea
            id="stop-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Optional"
            className="min-h-16"
          />
        </Field>
      </ConfirmDialog>
    </Panel>
  )
}

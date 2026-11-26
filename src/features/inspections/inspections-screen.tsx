"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { format } from "date-fns"
import { Download, Ellipsis } from "lucide-react"

import { ApiNotices } from "@/components/common/api-banners"
import { Segmented } from "@/components/common/filters"
import { PageHeader } from "@/components/common/page-header"
import { EmptyState, PanelSkeleton, QueryError } from "@/components/common/states"
import { StatusChip } from "@/components/common/status-chip"
import { Panel, ProgressRing } from "@/components/common/surfaces"
import { DatePicker } from "@/components/forms/date-picker"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { SESSIONS } from "@/config/app"
import { usePermission } from "@/hooks/use-session"
import { currentSession, parseLocal, todayISO } from "@/lib/clock"
import { downloadCsv } from "@/lib/csv"
import { fmtTime } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { isApiMode } from "@/services/api/config"
import { getSessionBoard, recordSessionExport, remindAssignees, type BoardTile, type SessionBoard } from "@/services/inspections"
import type { Session } from "@/types/domain"

import { InspectionSheet } from "./inspection-sheet"
import { BoardBlockCard } from "./session-board"

const STATUS_LABEL: Record<string, string> = {
  done: "Done",
  abnormal: "Abnormal",
  due: "Due",
  overdue: "Overdue",
  not_applicable: "Arrival exam pending",
}

function exportRows(board: SessionBoard) {
  return board.blocks.flatMap((b) =>
    b.tiles
      .filter((t) => t.animal)
      .map((t) => [
        t.kennel.code,
        t.animal!.name,
        STATUS_LABEL[t.check?.state ?? "due"] ?? "",
        t.check?.at ? fmtTime(t.check.at) : "",
        t.inspectorName ?? "",
        t.check?.state === "abnormal" ? t.label.replace(/^\d\d:\d\d · /, "") : t.check?.state === "done" ? "normal" : "",
      ])
  )
}

function SummaryCard({
  board,
  loading,
  date,
  today,
  onDate,
}: {
  board: SessionBoard | undefined
  loading: boolean
  date: string
  today: string
  onDate: (d: string) => void
}) {
  const t = board?.totals
  const due = t ? t.stillDue - t.overdue : 0
  return (
    <Panel className="flex flex-col gap-5 p-6 sm:flex-row sm:flex-wrap sm:items-center sm:px-7">
      <div className="flex shrink-0 items-center gap-5">
        <ProgressRing value={t && t.expected ? t.completed / t.expected : 0} size={76} stroke={8} />
        <div>
          <p className="text-metric whitespace-nowrap text-foreground" aria-live="polite">
            {loading ? "–" : (t?.completed ?? 0)}
            <span className="ml-1 text-2xl font-semibold text-muted-foreground">/ {loading ? "–" : (t?.expected ?? 0)}</span>
          </p>
          <p className="mt-1 text-[15px] text-muted-foreground">checks done</p>
        </div>
      </div>
      {t ? (
        <div className="flex flex-wrap items-center gap-2 lg:ml-4">
          <StatusChip tone="neutral" className="h-9 px-4 text-sm font-medium">
            {due} due
          </StatusChip>
          <StatusChip
            tone={t.overdue ? "danger" : "neutral"}
            className="h-9 px-4 text-sm font-medium"
            title={t.overdueList.length ? t.overdueList.join(" · ") : undefined}
          >
            {t.overdue} overdue
          </StatusChip>
          <StatusChip tone={t.abnormal ? "abnormal" : "neutral"} className="h-9 px-4 text-sm font-medium">
            {t.abnormal} abnormal
          </StatusChip>
        </div>
      ) : null}
      <div className="w-full sm:ml-auto sm:w-[176px]">
        <DatePicker value={date} onChange={onDate} max={today} ariaLabel="Inspection date" />
      </div>
    </Panel>
  )
}

export function InspectionsScreen() {
  const canRecord = usePermission("record")
  const [session, setSession] = useState<Session>(() => currentSession())
  const [date, setDate] = useState<string>(() => todayISO())
  const [openTile, setOpenTile] = useState<BoardTile | null>(null)
  const today = todayISO()

  const q = useQuery({ queryKey: ["inspection-board", date, session], queryFn: () => getSessionBoard(date, session) })

  const remind = useServiceMutation(() => remindAssignees(date, session), {
    success: (r) =>
      r.kennels === 0
        ? "Nothing to remind — every animal has been inspected this session"
        : `Reminder sent to ${r.notified} contractor${r.notified === 1 ? "" : "s"} for ${r.kennels} animal${r.kennels === 1 ? "" : "s"}`,
  })

  const exportCsv = useServiceMutation(
    async (board: SessionBoard) => {
      const rows = exportRows(board)
      downloadCsv(`inspections-${board.date}-${board.session}`, ["Kennel", "Animal", "Status", "Time", "Inspector", "Findings"], rows)
      await recordSessionExport(board.date, board.session, rows.length)
      return rows.length
    },
    { success: (n) => `Exported ${n} rows` }
  )

  const board = q.data

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inspections"
        eyebrow={`${format(parseLocal(date), "EEE d MMM")} · closes ${SESSIONS[session].closes}`}
        actions={
          <>
            <Segmented
              ariaLabel="Session"
              value={session}
              onChange={setSession}
              options={[
                { value: "AM", label: "AM" },
                { value: "PM", label: "PM" },
              ]}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem disabled={!board || exportCsv.isPending} onSelect={() => board && exportCsv.mutate(board)}>
                  <Download /> Export session CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {/* Reminders need contractor assignments, which the API doesn't provide. */}
            {canRecord && !isApiMode() ? (
              <Button onClick={() => remind.mutate()} loading={remind.isPending} disabled={date !== today}>
                Remind assignees
              </Button>
            ) : null}
          </>
        }
      />

      <ApiNotices notices={board?.notices} />

      {q.isError ? (
        <Panel>
          <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn’t load the session board" />
        </Panel>
      ) : (
        <>
          <SummaryCard board={board} loading={q.isPending} date={date} today={today} onDate={setDate} />

          {q.isPending ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Panel key={i}>
                  <PanelSkeleton lines={6} />
                </Panel>
              ))}
            </div>
          ) : board && board.blocks.length > 0 ? (
            <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
              {board.blocks.map((b) => (
                <BoardBlockCard key={b.block.code} block={b} onOpen={setOpenTile} />
              ))}
            </div>
          ) : (
            <Panel className="p-6">
              <EmptyState icon="search" title="No kennels in your scope" description="Kennel blocks you can access will appear here." />
            </Panel>
          )}
        </>
      )}

      <InspectionSheet tile={openTile} date={date} session={session} onClose={() => setOpenTile(null)} />
    </div>
  )
}

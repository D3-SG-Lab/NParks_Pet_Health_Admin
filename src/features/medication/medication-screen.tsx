"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Download, Ellipsis } from "lucide-react"

import { DemoDataBanner, MockDataBanner } from "@/components/common/api-banners"
import { PageTabs } from "@/components/common/filters"
import { PageHeader } from "@/components/common/page-header"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { usePermission } from "@/hooks/use-session"
import { downloadCsv } from "@/lib/csv"
import { fmtDate, fmtTime } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { isApiMode } from "@/services/api/config"
import { listAdministrations, listDueToday, listSchedules, recordMedicationExport } from "@/services/medication"

import { AdministrationLogTab } from "./administration-log"
import { DueTodayTab } from "./due-today"
import { ScheduleDrawer, type ScheduleDrawerState } from "./schedule-drawer"
import { SchedulesTab } from "./schedules-tab"

type Tab = "due" | "schedules" | "log"

export function MedicationScreen() {
  const canRecord = usePermission("record")
  const api = isApiMode()
  const [tab, setTab] = useState<Tab>("due")
  const [drawer, setDrawer] = useState<ScheduleDrawerState>(null)
  const due = useQuery({ queryKey: ["medication-due", "all"], queryFn: () => listDueToday("all") })
  const schedules = useQuery({ queryKey: ["medication-schedules", "", "all"], queryFn: () => listSchedules({ search: "", state: "all" }) })

  const exportLog = useServiceMutation(
    async () => {
      const rows = await listAdministrations({})
      downloadCsv(
        "medication-administration-log",
        ["Date", "Time", "Kennel", "Animal", "Item", "Dose", "Route", "Dose time", "Given by", "Remarks", "Linked case"],
        rows.map((r) => [
          fmtDate(r.administration.at),
          fmtTime(r.administration.at),
          r.animal.kennelCode,
          r.animal.name,
          r.schedule.item,
          r.schedule.dose,
          r.schedule.route,
          r.administration.doseTime,
          r.byName,
          r.administration.remarks,
          r.schedule.caseId ?? "",
        ])
      )
      await recordMedicationExport(rows.length)
      return rows.length
    },
    { success: (n) => `Exported ${n} administrations · export recorded in the audit log` }
  )

  const doses = due.data?.rows.reduce((n, r) => n + r.schedule.doseTimes.length, 0)
  const overdue = due.data?.counts.overdue ?? 0
  const eyebrow = due.data ? `${doses} dose${doses === 1 ? "" : "s"} today${overdue ? ` · ${overdue} overdue` : ""}` : "Today’s doses"
  // API mode: schedules have no endpoint (demo data), so adding one is offered only beside the demo schedules.
  const canAdd = canRecord && (!api || tab !== "due")
  const addSchedule = canAdd ? () => setDrawer({ mode: "add" }) : undefined

  return (
    <div className="space-y-6">
      <PageHeader
        title="Medication"
        eyebrow={eyebrow}
        actions={
          <>
            {/* The administration log is demo data in API mode (no history endpoint), so no export. */}
            {api ? null : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="More actions">
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem disabled={exportLog.isPending} onSelect={() => exportLog.mutate()}>
                    <Download /> Export log CSV
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {addSchedule ? <Button onClick={addSchedule}>Add schedule</Button> : null}
          </>
        }
      />
      <PageTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "due", label: "Today", count: due.data?.counts.all },
          { value: "schedules", label: "Schedules", count: schedules.data?.length },
          { value: "log", label: "Log" },
        ]}
      />
      <div role="tabpanel" className="space-y-4">
        {tab === "due" ? (
          <DemoDataBanner area="medication" />
        ) : (
          <MockDataBanner what="Medication schedules and the administration history" />
        )}
        {tab === "due" ? (
          <DueTodayTab onAddSchedule={addSchedule} />
        ) : tab === "schedules" ? (
          <SchedulesTab onEdit={(row) => setDrawer({ mode: "edit", row })} />
        ) : (
          <AdministrationLogTab />
        )}
      </div>
      <ScheduleDrawer state={drawer} onClose={() => setDrawer(null)} />
    </div>
  )
}

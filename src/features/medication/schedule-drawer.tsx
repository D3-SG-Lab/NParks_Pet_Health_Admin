"use client"

import { MockDataBanner } from "@/components/common/api-banners"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import type { ScheduleRow } from "@/services/medication"

import { ScheduleForm } from "./schedule-form"

export type ScheduleDrawerState = { mode: "add" } | { mode: "edit"; row: ScheduleRow } | null

/** Right drawer for adding or editing a medication schedule. */
export function ScheduleDrawer({ state, onClose }: { state: ScheduleDrawerState; onClose: () => void }) {
  const editing = state?.mode === "edit" ? state.row : null
  return (
    <Sheet open={Boolean(state)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-hidden p-0 data-[side=right]:sm:max-w-[480px]">
        <div className="px-6 pt-7 pb-2 sm:px-7">
          <SheetTitle className="pr-10">{editing ? "Edit schedule" : "Add schedule"}</SheetTitle>
          <SheetDescription className={editing ? "mt-1" : "sr-only"}>
            {editing ? `${editing.animal.name} · ${editing.animal.kennelCode}` : "Schedules appear in today’s doses from their start date."}
          </SheetDescription>
        </div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-6 pt-3 pb-7 sm:px-7">
          <MockDataBanner what="Medication schedules" className="mb-5" />
          {state ? (
            <ScheduleForm
              key={editing?.schedule.id ?? "new"}
              schedule={editing?.schedule}
              idPrefix="drawer-sched"
              onDone={onClose}
              onCancel={onClose}
            />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}

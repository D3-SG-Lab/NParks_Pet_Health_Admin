"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"

import { Segmented } from "@/components/common/filters"
import { DateTimePicker } from "@/components/forms/date-picker"
import { Field, FormError } from "@/components/forms/field"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SESSIONS } from "@/config/app"
import { addDays, todayISO } from "@/lib/clock"
import { errorMessage, isApiError } from "@/lib/errors"
import { useServiceMutation } from "@/lib/query"
import { addFollowUp } from "@/services/cases"
import { assignFollowUp, listAssignees } from "@/services/dashboard"

const QUICK_ACTIONS = ["Recheck stool", "Vet review", "Weigh"]

type DuePreset = "today_pm" | "tomorrow_am" | "pick"

const schema = z.object({
  action: z.string().trim().min(3, "Describe the follow-up action.").max(120, "Keep the action under 120 characters."),
  assigneeId: z.string().min(1, "Pick who should do this."),
  dueAt: z.string().min(1, "Pick a due date and time."),
})
type FormValues = z.infer<typeof schema>

function presetDue(p: DuePreset): string {
  if (p === "today_pm") return `${todayISO()}T${SESSIONS.PM.due}:00`
  if (p === "tomorrow_am") return `${addDays(todayISO(), 1)}T${SESSIONS.AM.due}:00`
  return ""
}

/**
 * Mount it only while open (`{open ? <FollowUpDialog … /> : null}`) so each opening starts with a fresh form.
 *
 * "Add follow-up" (case detail) / "Assign follow-up" (Today row): action with
 * quick picks, assignee, due (Today PM · Tomorrow AM · Pick date).
 */
export function FollowUpDialog({
  open,
  onOpenChange,
  mode,
  animal,
  caseId,
  defaultAssigneeId,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** "add" adds to `caseId`; "assign" assigns from the Today list (case or monitored animal). */
  mode: "add" | "assign"
  animal: { id: string; name: string; kennelCode: string }
  caseId: string | null
  defaultAssigneeId?: string | null
  onDone?: () => void
}) {
  const [preset, setPreset] = useState<DuePreset>("today_pm")
  const assignees = useQuery({ queryKey: ["assignees", animal.id], queryFn: () => listAssignees(animal.id), enabled: open })
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { action: "", assigneeId: defaultAssigneeId ?? "", dueAt: presetDue("today_pm") },
  })

  const mutation = useServiceMutation(
    async (v: FormValues) => {
      if (mode === "add" && caseId) await addFollowUp(caseId, v)
      else await assignFollowUp(animal.id, v, caseId)
    },
    {
      success: (_d, v) =>
        `Follow-up assigned to ${assignees.data?.find((a) => a.id === v.assigneeId)?.name.replace(" (you)", "") ?? "assignee"}`,
      silentError: true,
      onSuccess: () => {
        onOpenChange(false)
        onDone?.()
      },
      onError: (e) => {
        if (isApiError(e) && e.field && ["assigneeId", "action", "dueAt"].includes(e.field))
          form.setError(e.field as keyof FormValues, { message: e.message })
      },
    }
  )

  const errors = form.formState.errors
  const title = mode === "add" ? "Add follow-up" : "Assign follow-up"
  const subtitle = mode === "add" && caseId ? `${caseId} · ${animal.name}` : `${animal.name} · ${animal.kennelCode}`

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader className="gap-1">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-[15px]">{subtitle}</DialogDescription>
        </DialogHeader>
        <form id="follow-up-form" className="space-y-5" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          <Field label="Action" htmlFor="fu-action" error={errors.action?.message}>
            <Input
              id="fu-action"
              placeholder="e.g. Recheck stool at PM inspection"
              aria-invalid={Boolean(errors.action)}
              {...form.register("action")}
            />
            <div className="flex flex-wrap gap-2 pt-1">
              {QUICK_ACTIONS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => form.setValue("action", a, { shouldValidate: form.formState.isSubmitted })}
                  className="inline-flex h-7 items-center rounded-full bg-muted px-3 text-[13px] font-medium text-foreground/80 hover:bg-border-strong"
                >
                  {a}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Assign to" htmlFor="fu-assignee" error={errors.assigneeId?.message}>
            <Controller
              control={form.control}
              name="assigneeId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="fu-assignee" className="w-full" aria-invalid={Boolean(errors.assigneeId)}>
                    <SelectValue placeholder={assignees.isPending ? "Loading…" : "Choose a person"} />
                  </SelectTrigger>
                  <SelectContent>
                    {(assignees.data ?? []).map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="Due" error={errors.dueAt?.message}>
            <Segmented
              ariaLabel="Due"
              className="self-start"
              value={preset}
              onChange={(p) => {
                setPreset(p)
                form.setValue("dueAt", presetDue(p), { shouldValidate: form.formState.isSubmitted })
              }}
              options={[
                { value: "today_pm", label: "Today PM" },
                { value: "tomorrow_am", label: "Tomorrow AM" },
                { value: "pick", label: "Pick date" },
              ]}
            />
            {preset === "pick" ? (
              <Controller
                control={form.control}
                name="dueAt"
                render={({ field }) => <DateTimePicker value={field.value} onChange={field.onChange} min={todayISO()} />}
              />
            ) : null}
          </Field>
          <FormError
            message={mutation.error && !(isApiError(mutation.error) && mutation.error.field) ? errorMessage(mutation.error) : null}
          />
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="follow-up-form" loading={mutation.isPending}>
            {title}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

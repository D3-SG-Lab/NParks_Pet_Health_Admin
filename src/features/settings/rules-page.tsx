"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { zodResolver } from "@hookform/resolvers/zod"
import { BellOff, BellRing, Pencil, Plus, Send } from "lucide-react"
import { Controller, useForm, useWatch, type UseFormReturn } from "react-hook-form"
import { toast } from "sonner"
import { z } from "zod"

import { ConfirmDialog } from "@/components/common/confirm-dialog"
import { StatusChip } from "@/components/common/status-chip"
import { EmptyState, QueryError } from "@/components/common/states"
import { Panel } from "@/components/common/surfaces"
import { Field, FormError } from "@/components/forms/field"
import { Table, TableMessageRow, TableScroll, TableSkeletonRows, Td, Th, THead, Tr } from "@/components/tables/data-table"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { errorMessage } from "@/lib/errors"
import { useServiceMutation } from "@/lib/query"
import { cn } from "@/lib/utils"
import {
  RULE_PLACEHOLDERS,
  listNotificationRules,
  renderRulePreview,
  saveNotificationRule,
  sendTestNotification,
  setRuleEnabled,
  type NotificationRuleInput,
} from "@/services/master-data"
import type { NotificationEvent, NotificationRule } from "@/types/domain"

import { settingsKeys } from "./keys"
import { ActionMenu, FormDialog, FormDrawer, SettingsPage, applyApiError, useClosable } from "./shared"

const EVENT_LABEL: Record<NotificationEvent, string> = {
  case_created: "New case created",
  case_reopened: "Case reopened",
  case_assigned: "Case assigned to you",
  follow_up_overdue: "Follow-up overdue",
  checks_due: "Checks due",
  observation_needs_review: "Observation needs review",
  daily_digest: "Daily digest",
}
const ESCALATE_TO = ["Supervisors (all kennels)", "Supervisors (same kennel block)", "Vets"]

const channelLabel = (c: NotificationRule["channels"]) => [c.push && "Push", c.email && "Email"].filter(Boolean).join(" + ") || "—"

/** Sends a test notification to the signed-in user. */
function useSendTest() {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const send = async (input: NotificationRuleInput) => {
    setBusy(true)
    try {
      await sendTestNotification(input)
      await qc.invalidateQueries({ queryKey: ["notifications"] })
      toast.success("Test notification sent to you")
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return { send, busy }
}

function ruleInput(rule: NotificationRule): NotificationRuleInput {
  const { id, ...rest } = rule
  void id
  return rest
}

export function RulesPage() {
  const q = useQuery({ queryKey: settingsKeys.rules, queryFn: listNotificationRules })
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<NotificationRule | null>(null)
  const [turningOff, setTurningOff] = useState<NotificationRule | null>(null)
  const test = useSendTest()
  const toggle = useServiceMutation(({ id, enabled }: { id: string; enabled: boolean }) => setRuleEnabled(id, enabled), {
    success: (_, v) => (v.enabled ? "Rule turned on" : "Rule turned off"),
    onSuccess: () => setTurningOff(null),
  })
  const rules = q.data ?? []

  return (
    <SettingsPage
      title="Notification rules"
      eyebrow="people only get alerts for their role and kennels"
      mock="Notification rules"
      actions={
        <Button onClick={() => setAdding(true)}>
          <Plus /> Add rule
        </Button>
      }
    >
      <Panel className="overflow-hidden">
        {q.error ? (
          <QueryError error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <TableScroll>
            <Table className="min-w-[860px]">
              <THead>
                <tr>
                  <Th>Event</Th>
                  <Th>Who gets it</Th>
                  <Th>Channel</Th>
                  <Th>When</Th>
                  <Th>On</Th>
                  <Th className="w-16">
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </THead>
              <tbody>
                {q.isPending ? (
                  <TableSkeletonRows rows={7} cols={6} />
                ) : rules.length === 0 ? (
                  <TableMessageRow cols={6}>
                    <EmptyState title="No notification rules" icon="search" />
                  </TableMessageRow>
                ) : (
                  rules.map((r) => (
                    <Tr key={r.id}>
                      <Td>
                        <p className={cn("font-semibold", r.enabled ? "text-foreground" : "text-muted-foreground")}>{r.name}</p>
                        {r.subtitle ? (
                          <p className="text-[13px] text-muted-foreground">{r.subtitle === "Escalation" ? "Escalates" : r.subtitle}</p>
                        ) : null}
                      </Td>
                      <Td>{r.recipients}</Td>
                      <Td>
                        <StatusChip tone="neutral">{channelLabel(r.channels)}</StatusChip>
                      </Td>
                      <Td className="text-muted-foreground">{r.timing}</Td>
                      <Td>
                        <Switch
                          checked={r.enabled}
                          aria-label={`${r.name} on`}
                          onCheckedChange={(c) => toggle.mutate({ id: r.id, enabled: c })}
                        />
                      </Td>
                      <Td align="right">
                        <ActionMenu
                          label={`Actions for ${r.name}`}
                          items={[
                            { label: "Edit rule", icon: Pencil, onSelect: () => setEditing(r) },
                            { label: "Send test", icon: Send, disabled: test.busy, onSelect: () => void test.send(ruleInput(r)) },
                            r.enabled
                              ? { label: "Turn off rule…", icon: BellOff, destructive: true, onSelect: () => setTurningOff(r) }
                              : { label: "Turn on rule", icon: BellRing, onSelect: () => toggle.mutate({ id: r.id, enabled: true }) },
                          ]}
                        />
                      </Td>
                    </Tr>
                  ))
                )}
              </tbody>
            </Table>
          </TableScroll>
        )}
      </Panel>

      {adding ? <AddRuleDialog onClose={() => setAdding(false)} /> : null}
      {editing ? <EditRuleDrawer key={editing.id} rule={editing} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={turningOff !== null}
        onOpenChange={(o) => !o && setTurningOff(null)}
        icon={<span className="text-lg font-bold">!</span>}
        title={`Turn off “${turningOff?.name ?? ""}”?`}
        description="People will stop getting this alert until you turn it back on."
        confirmLabel="Turn off"
        destructive
        loading={toggle.isPending}
        onConfirm={() => turningOff && toggle.mutate({ id: turningOff.id, enabled: false })}
      />
    </SettingsPage>
  )
}

const schema = z
  .object({
    event: z.enum([
      "case_created",
      "case_reopened",
      "case_assigned",
      "follow_up_overdue",
      "checks_due",
      "observation_needs_review",
      "daily_digest",
    ]),
    name: z.string().trim().min(1, "Enter the rule name."),
    recipients: z.string().trim().min(1, "Enter who gets it."),
    timing: z.string().trim(),
    push: z.boolean(),
    email: z.boolean(),
    escalateAfter: z.number({ message: "Escalate after must be at least 1." }).nullable(),
    escalateUnit: z.enum(["hours past due", "minutes past due"]),
    escalateTo: z.string(),
    template: z.string().trim().min(1, "Enter the message."),
  })
  .superRefine((v, ctx) => {
    if (!v.push && !v.email) ctx.addIssue({ code: "custom", path: ["push"], message: "Pick at least one channel." })
    if (v.event === "follow_up_overdue") {
      if (!v.escalateAfter || Number.isNaN(v.escalateAfter) || v.escalateAfter < 1)
        ctx.addIssue({ code: "custom", path: ["escalateAfter"], message: "Escalate after must be at least 1." })
      if (!v.escalateTo) ctx.addIssue({ code: "custom", path: ["escalateTo"], message: "Pick who to escalate to." })
    } else if (!v.timing) ctx.addIssue({ code: "custom", path: ["timing"], message: "Enter when it is sent." })
  })
type Values = z.infer<typeof schema>
const FIELDS = ["name", "recipients", "escalateAfter", "escalateTo", "channels", "timing", "template"] as const

function toInput(v: Values, rule: NotificationRule | null): NotificationRuleInput {
  const escalation = v.event === "follow_up_overdue"
  return {
    event: v.event,
    name: v.name.trim(),
    subtitle: escalation ? "Escalation" : (rule?.subtitle ?? null),
    recipients: v.recipients.trim(),
    channels: { push: v.push, email: v.email },
    timing:
      escalation && v.escalateAfter
        ? `${v.escalateAfter} ${v.escalateUnit === "minutes past due" ? "min" : "h"} after due`
        : v.timing.trim(),
    enabled: rule?.enabled ?? true,
    escalateAfter: escalation ? v.escalateAfter : null,
    escalateUnit: escalation ? v.escalateUnit : null,
    escalateTo: escalation ? v.escalateTo : null,
    template: v.template.trim(),
  }
}

function valuesOf(rule: NotificationRule): Values {
  return {
    event: rule.event,
    name: rule.name,
    recipients: rule.recipients,
    timing: rule.timing,
    push: rule.channels.push,
    email: rule.channels.email,
    escalateAfter: rule.escalateAfter,
    escalateUnit: rule.escalateUnit ?? "hours past due",
    escalateTo: rule.escalateTo ?? "",
    template: rule.template,
  }
}

/** Notify, channel and timing (with escalation for "Follow-up overdue"). */
function DeliveryFields({ form }: { form: UseFormReturn<Values> }) {
  const errors = form.formState.errors
  const event = useWatch({ control: form.control, name: "event" })
  const escalation = event === "follow_up_overdue"
  return (
    <>
      <Field label={escalation ? "Notify first" : "Notify"} htmlFor="nr-recipients" error={errors.recipients?.message}>
        <Input
          id="nr-recipients"
          placeholder="e.g. Assigned officer · Vets"
          aria-invalid={Boolean(errors.recipients) || undefined}
          {...form.register("recipients")}
        />
      </Field>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">Channel</legend>
        <div className="flex flex-wrap gap-5">
          {(["push", "email"] as const).map((c) => (
            <Controller
              key={c}
              control={form.control}
              name={c}
              render={({ field }) => (
                <label className="flex items-center gap-2.5 text-sm">
                  <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                  {c === "push" ? "Push" : "Email"}
                </label>
              )}
            />
          ))}
        </div>
        {errors.push ? <p className="text-[13px] text-destructive">{errors.push.message}</p> : null}
      </fieldset>
      {escalation ? (
        <>
          <Field label="Escalate after" htmlFor="nr-after" error={errors.escalateAfter?.message}>
            <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2">
              <Input
                id="nr-after"
                type="number"
                min={1}
                aria-invalid={Boolean(errors.escalateAfter) || undefined}
                {...form.register("escalateAfter", { valueAsNumber: true })}
              />
              <Controller
                control={form.control}
                name="escalateUnit"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" aria-label="Escalation unit">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="hours past due">hours past due</SelectItem>
                      <SelectItem value="minutes past due">minutes past due</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </Field>
          <Field label="Escalate to" htmlFor="nr-to" error={errors.escalateTo?.message}>
            <Controller
              control={form.control}
              name="escalateTo"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="nr-to" className="w-full">
                    <SelectValue placeholder="Pick who" />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from(new Set([...ESCALATE_TO, field.value].filter(Boolean))).map((x) => (
                      <SelectItem key={x} value={x}>
                        {x}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
        </>
      ) : (
        <Field label="Timing" htmlFor="nr-timing" error={errors.timing?.message}>
          <Input
            id="nr-timing"
            placeholder="e.g. Immediately"
            aria-invalid={Boolean(errors.timing) || undefined}
            {...form.register("timing")}
          />
        </Field>
      )}
    </>
  )
}

function AddRuleDialog({ onClose }: { onClose: () => void }) {
  const [open, close] = useClosable(onClose)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      event: "case_created",
      name: EVENT_LABEL.case_created,
      recipients: "",
      timing: "Immediately",
      push: true,
      email: false,
      escalateAfter: 2,
      escalateUnit: "hours past due",
      escalateTo: ESCALATE_TO[0],
      template: "{kennel} {pet}: {action}",
    },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const save = useServiceMutation((v: Values) => saveNotificationRule(null, toInput(v, null)), {
    success: (_, v) => `${v.name.trim()} added`,
    silentError: true,
    onSuccess: close,
    onError: (e) => setFormError(applyApiError(form, e, FIELDS)),
  })
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title="Add rule"
      description="Only people in scope get it"
      onSubmit={form.handleSubmit((v) => {
        setFormError(null)
        save.mutate(v)
      })}
      footer={
        <>
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            Add rule
          </Button>
        </>
      }
    >
      <FormError message={formError} />
      <Field label="When this happens" htmlFor="nr-event">
        <Controller
          control={form.control}
          name="event"
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={(v) => {
                const prev = EVENT_LABEL[field.value]
                field.onChange(v)
                // Keep the rule name in step with the event unless it was edited.
                if (form.getValues("name") === prev) form.setValue("name", EVENT_LABEL[v as NotificationEvent])
              }}
            >
              <SelectTrigger id="nr-event" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(EVENT_LABEL) as NotificationEvent[]).map((e) => (
                  <SelectItem key={e} value={e}>
                    {EVENT_LABEL[e]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </Field>
      <DeliveryFields form={form} />
    </FormDialog>
  )
}

function EditRuleDrawer({ rule, onClose }: { rule: NotificationRule; onClose: () => void }) {
  const [open, close] = useClosable(onClose)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: valuesOf(rule) })
  const [formError, setFormError] = useState<string | null>(null)
  const test = useSendTest()
  const [name, template] = useWatch({ control: form.control, name: ["name", "template"] })
  const errors = form.formState.errors
  const save = useServiceMutation((v: Values) => saveNotificationRule(rule.id, toInput(v, rule)), {
    success: (_, v) => `${v.name.trim()} saved`,
    silentError: true,
    onSuccess: close,
    onError: (e) => setFormError(applyApiError(form, e, FIELDS)),
  })
  return (
    <FormDrawer
      open={open}
      onOpenChange={(o) => !o && close()}
      title={rule.name}
      onSubmit={form.handleSubmit((v) => {
        setFormError(null)
        save.mutate(v)
      })}
      footer={
        <>
          <Button type="button" variant="outline" loading={test.busy} onClick={form.handleSubmit((v) => test.send(toInput(v, rule)))}>
            Send test
          </Button>
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            Save changes
          </Button>
        </>
      }
    >
      <FormError message={formError} />
      <Field label="Rule name" htmlFor="nr-name" error={errors.name?.message}>
        <Input id="nr-name" aria-invalid={Boolean(errors.name) || undefined} {...form.register("name")} />
      </Field>
      <DeliveryFields form={form} />
      <Field label="Message" htmlFor="nr-template" error={errors.template?.message} hint={`You can use ${RULE_PLACEHOLDERS.join(", ")}`}>
        <Textarea id="nr-template" rows={2} aria-invalid={Boolean(errors.template) || undefined} {...form.register("template")} />
      </Field>
      <div>
        <p className="mb-2 text-sm font-semibold">Preview</p>
        <div className="flex gap-3 rounded-2xl bg-muted p-3.5">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-[11px] font-bold text-primary-foreground">
            AQC
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-semibold">{name || "Rule"} · KC3-2 Teddy</p>
            <p className="text-[13px] text-muted-foreground">{renderRulePreview(template ?? "")}</p>
          </div>
        </div>
      </div>
    </FormDrawer>
  )
}

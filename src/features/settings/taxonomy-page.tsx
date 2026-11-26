"use client"

import { useState, type KeyboardEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { zodResolver } from "@hookform/resolvers/zod"
import { Ban, Pencil, Plus, Power, X } from "lucide-react"
import { Controller, useForm, type UseFormReturn } from "react-hook-form"
import { z } from "zod"

import { ConfirmDialog } from "@/components/common/confirm-dialog"
import { FilterChips } from "@/components/common/filters"
import { EmptyState, QueryError } from "@/components/common/states"
import { Panel } from "@/components/common/surfaces"
import { Field, FormError } from "@/components/forms/field"
import { Table, TableMessageRow, TableScroll, TableSkeletonRows, Td, Th, THead, Tr } from "@/components/tables/data-table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useServiceMutation } from "@/lib/query"
import { cn } from "@/lib/utils"
import { listTaxonomy, saveSign, setSignActive, type SignRow } from "@/services/master-data"
import type { BodySystemId } from "@/types/domain"

import { settingsKeys } from "./keys"
import { ActionMenu, FormDialog, FormDrawer, SettingsPage, applyApiError, useClosable } from "./shared"

export function TaxonomyPage() {
  const q = useQuery({ queryKey: settingsKeys.taxonomy, queryFn: listTaxonomy })
  const [system, setSystem] = useState<BodySystemId>("gastrointestinal")
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<SignRow | null>(null)
  const [deactivating, setDeactivating] = useState<SignRow | null>(null)
  const toggle = useServiceMutation(({ code, active }: { code: string; active: boolean }) => setSignActive(code, active), {
    success: (_, v) => (v.active ? `${v.code} is offered to the AI again` : `${v.code} deactivated · kept on existing records`),
    onSuccess: () => setDeactivating(null),
  })

  const systems = q.data?.systems ?? []
  const signs = (q.data?.signs ?? []).filter((r) => r.sign.bodySystem === system)

  return (
    <SettingsPage
      title="Symptom taxonomy"
      eyebrow={q.data ? `taxonomy ${q.data.version} · used by the AI` : "used by the AI"}
      mock="The symptom taxonomy"
      actions={
        <Button onClick={() => setAdding(true)} disabled={!q.data}>
          <Plus /> Add sign
        </Button>
      }
    >
      {q.error ? (
        <Panel>
          <QueryError error={q.error} onRetry={() => q.refetch()} />
        </Panel>
      ) : (
        <>
          {q.isPending ? (
            <Skeleton className="h-11 w-full max-w-2xl rounded-full" />
          ) : (
            <FilterChips
              ariaLabel="Body system"
              options={systems.map((s) => ({ value: s.id, label: s.name, count: s.count }))}
              value={system}
              onChange={setSystem}
            />
          )}
          <Panel className="overflow-hidden">
            <TableScroll>
              <Table className="min-w-[880px]">
                <THead>
                  <tr>
                    <Th>Code</Th>
                    <Th>Sign</Th>
                    <Th>Words the AI also accepts</Th>
                    <Th>Related window</Th>
                    <Th>Seen in 30 days</Th>
                    <Th>Active</Th>
                    <Th className="w-16">
                      <span className="sr-only">Actions</span>
                    </Th>
                  </tr>
                </THead>
                <tbody>
                  {q.isPending ? (
                    <TableSkeletonRows rows={6} cols={7} />
                  ) : signs.length === 0 ? (
                    <TableMessageRow cols={7}>
                      <EmptyState icon="search" title="No signs in this body system" />
                    </TableMessageRow>
                  ) : (
                    signs.map((r) => (
                      <Tr key={r.sign.code}>
                        <Td className="whitespace-nowrap text-muted-foreground tabular-nums">{r.sign.code}</Td>
                        <Td className={cn("font-semibold", !r.sign.active && "text-muted-foreground")}>{r.sign.name}</Td>
                        <Td className="max-w-[320px] text-muted-foreground">
                          {r.sign.synonyms.length ? r.sign.synonyms.join(" · ") : "—"}
                        </Td>
                        <Td className="whitespace-nowrap">{r.sign.relatedWindowDays} days</Td>
                        <Td className="tabular-nums">{r.observations30d}</Td>
                        <Td>
                          <Switch
                            checked={r.sign.active}
                            aria-label={`${r.sign.name} active`}
                            onCheckedChange={(c) => toggle.mutate({ code: r.sign.code, active: c })}
                          />
                        </Td>
                        <Td align="right">
                          <ActionMenu
                            label={`Actions for ${r.sign.code} ${r.sign.name}`}
                            items={[
                              { label: "Edit sign", icon: Pencil, onSelect: () => setEditing(r) },
                              r.sign.active
                                ? { label: "Deactivate…", icon: Ban, destructive: true, onSelect: () => setDeactivating(r) }
                                : { label: "Activate", icon: Power, onSelect: () => toggle.mutate({ code: r.sign.code, active: true }) },
                            ]}
                          />
                        </Td>
                      </Tr>
                    ))
                  )}
                </tbody>
              </Table>
            </TableScroll>
          </Panel>
        </>
      )}

      {adding ? <AddSignDialog systems={systems} defaultSystem={system} onClose={() => setAdding(false)} onSaved={setSystem} /> : null}
      {editing ? <EditSignDrawer key={editing.sign.code} row={editing} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={deactivating !== null}
        onOpenChange={(o) => !o && setDeactivating(null)}
        icon={<span className="text-lg font-bold">!</span>}
        title={`Deactivate ${deactivating?.sign.name ?? "sign"}?`}
        description="The AI stops offering it. Existing records keep it."
        confirmLabel="Deactivate"
        destructive
        loading={toggle.isPending}
        onConfirm={() => deactivating && toggle.mutate({ code: deactivating.sign.code, active: false })}
      />
    </SettingsPage>
  )
}

const schema = z.object({
  bodySystem: z.string().min(1),
  name: z.string().trim().min(1, "Enter the sign name."),
  synonyms: z.array(z.string()),
  relatedWindowDays: z
    .number({ message: "Enter the related window." })
    .int("Whole days only.")
    .min(1, "Related window must be 1–90 days.")
    .max(90, "Related window must be 1–90 days."),
})
type Values = z.infer<typeof schema>
const FIELDS = ["name", "relatedWindowDays", "bodySystem", "synonyms"] as const

/** Chip input: type a word and press Enter or comma; × removes. */
function SynonymInput({ value, onChange, id }: { value: string[]; onChange: (v: string[]) => void; id: string }) {
  const [draft, setDraft] = useState("")
  const add = () => {
    const s = draft.trim().toLowerCase()
    if (s && !value.includes(s)) onChange([...value, s])
    setDraft("")
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault()
      add()
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1))
    }
  }
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5 focus-within:border-foreground/40 focus-within:ring-3 focus-within:ring-link/15">
      {value.map((s) => (
        <span key={s} className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pr-1 pl-3 text-[13px] font-medium">
          {s}
          <button
            type="button"
            className="rounded-full p-0.5 text-muted-foreground hover:bg-border-strong hover:text-foreground"
            aria-label={`Remove ${s}`}
            onClick={() => onChange(value.filter((x) => x !== s))}
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={add}
        placeholder={value.length ? "+ Add" : "Type a word and press Enter"}
        className="h-7 min-w-[140px] flex-1 bg-transparent px-1 text-sm outline-none"
      />
    </div>
  )
}

function SignFields({ form }: { form: UseFormReturn<Values> }) {
  const errors = form.formState.errors
  return (
    <>
      <Field label="Sign" htmlFor="sg-name" error={errors.name?.message}>
        <Input id="sg-name" aria-invalid={Boolean(errors.name) || undefined} {...form.register("name")} />
      </Field>
      <Field label="Words the AI also accepts" htmlFor="sg-syn" hint="Officer wording the AI should map to this sign.">
        <Controller
          control={form.control}
          name="synonyms"
          render={({ field }) => <SynonymInput id="sg-syn" value={field.value} onChange={field.onChange} />}
        />
      </Field>
      <Field
        label="Related window (days)"
        htmlFor="sg-window"
        error={errors.relatedWindowDays?.message}
        hint="Signs within this window suggest reopening a case."
      >
        <Input
          id="sg-window"
          type="number"
          min={1}
          max={90}
          className="w-32"
          aria-invalid={Boolean(errors.relatedWindowDays) || undefined}
          {...form.register("relatedWindowDays", { valueAsNumber: true })}
        />
      </Field>
    </>
  )
}

function AddSignDialog({
  systems,
  defaultSystem,
  onClose,
  onSaved,
}: {
  systems: { id: BodySystemId; name: string }[]
  defaultSystem: BodySystemId
  onClose: () => void
  onSaved: (s: BodySystemId) => void
}) {
  const [open, close] = useClosable(onClose)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { bodySystem: defaultSystem, name: "", synonyms: [], relatedWindowDays: 14 },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const save = useServiceMutation((v: Values) => saveSign(null, { ...v, bodySystem: v.bodySystem as BodySystemId, active: true }), {
    success: (code) => `${code} added to the taxonomy`,
    silentError: true,
    onSuccess: (_, v) => {
      onSaved(v.bodySystem as BodySystemId)
      close()
    },
    onError: (e) => setFormError(applyApiError(form, e, FIELDS)),
  })
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title="Add sign"
      description={systems.find((s) => s.id === defaultSystem)?.name}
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
            Add sign
          </Button>
        </>
      }
    >
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Body system" htmlFor="sg-system">
          <Controller
            control={form.control}
            name="bodySystem"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="sg-system" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {systems.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field label="Code" htmlFor="sg-code" hint="Set automatically">
          <Input id="sg-code" value="Next free code" readOnly disabled />
        </Field>
      </div>
      <SignFields form={form} />
    </FormDialog>
  )
}

function EditSignDrawer({ row, onClose }: { row: SignRow; onClose: () => void }) {
  const [open, close] = useClosable(onClose)
  const s = row.sign
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { bodySystem: s.bodySystem, name: s.name, synonyms: s.synonyms, relatedWindowDays: s.relatedWindowDays },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const save = useServiceMutation((v: Values) => saveSign(s.code, { ...v, bodySystem: s.bodySystem, active: s.active }), {
    success: (code) => `${code} saved`,
    silentError: true,
    onSuccess: close,
    onError: (e) => setFormError(applyApiError(form, e, FIELDS)),
  })
  return (
    <FormDrawer
      open={open}
      onOpenChange={(o) => !o && close()}
      title={`Edit ${s.code} · ${s.name}`}
      description="Changes update the taxonomy version. The AI picks them up on its next run."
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
            Save changes
          </Button>
        </>
      }
    >
      <FormError message={formError} />
      <Field label="Code" htmlFor="sg-code-edit" hint="The code and body system can’t change.">
        <Input id="sg-code-edit" value={s.code} readOnly disabled />
      </Field>
      <SignFields form={form} />
    </FormDrawer>
  )
}

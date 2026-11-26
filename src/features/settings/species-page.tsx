"use client"

import Link from "next/link"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { zodResolver } from "@hookform/resolvers/zod"
import { Ban, ClipboardList, Pencil, Plus, Power } from "lucide-react"
import { Controller, useForm, type UseFormReturn } from "react-hook-form"
import { z } from "zod"

import { ConfirmDialog } from "@/components/common/confirm-dialog"
import { EmptyState, QueryError } from "@/components/common/states"
import { Panel } from "@/components/common/surfaces"
import { Field, FormError } from "@/components/forms/field"
import { Table, TableMessageRow, TableScroll, TableSkeletonRows, Td, Th, THead, Tr } from "@/components/tables/data-table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useServiceMutation } from "@/lib/query"
import { cn } from "@/lib/utils"
import { isApiMode } from "@/services/api/config"
import { KENNEL_TYPES, listSpecies, listTemplates, saveSpecies, setSpeciesEnabled, type SpeciesRow } from "@/services/master-data"
import type { KennelType } from "@/types/domain"

import { settingsKeys } from "./keys"
import { ActionMenu, FormDialog, FormDrawer, Note, SettingsPage, TogglePills, applyApiError, useClosable } from "./shared"

/** "Dog run · small, Dog run · medium, Dog run · large" → "Dog run S / M / L". */
export function kennelTypesLabel(types: KennelType[]): string {
  const sizes = types.filter((t) => t.startsWith("Dog run · ")).map((t) => t.replace("Dog run · ", "")[0].toUpperCase())
  const others = types.filter((t) => !t.startsWith("Dog run · ")).map((t) => (t === "Isolation room" ? "Isolation" : t))
  const parts = [sizes.length ? `Dog run ${sizes.join(" / ")}` : null, ...others].filter(Boolean)
  return parts.length ? parts.join(", ") : "—"
}

const templateHref = (id: string) => `/settings/templates?template=${encodeURIComponent(`${id}@live`)}`

/**
 * API mode: `/master-data/species` stores a name and an active flag only —
 * list, create and `PATCH …/status`; there is no update endpoint.
 */
const API = isApiMode()

export function SpeciesPage() {
  const q = useQuery({ queryKey: settingsKeys.species, queryFn: listSpecies })
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<SpeciesRow | null>(null)
  const [disabling, setDisabling] = useState<SpeciesRow | null>(null)
  const toggle = useServiceMutation(({ id, enabled }: { id: string; enabled: boolean }) => setSpeciesEnabled(id, enabled), {
    success: (_, v) => (v.enabled ? "Species shown on New arrival" : "Species hidden from New arrival"),
    onSuccess: () => setDisabling(null),
  })
  const cols = API ? 3 : 7

  return (
    <SettingsPage
      title="Species"
      eyebrow="shown on New arrival"
      actions={
        <Button onClick={() => setAdding(true)}>
          <Plus /> Add species
        </Button>
      }
    >
      <Panel className="overflow-hidden">
        {q.error ? (
          <QueryError error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <TableScroll>
            <Table className={API ? "min-w-[420px]" : "min-w-[900px]"}>
              <THead>
                <tr>
                  <Th>Species</Th>
                  {API ? null : (
                    <>
                      <Th>Inspection checklist</Th>
                      <Th>Default stay</Th>
                      <Th>Kennel types</Th>
                      <Th>Active animals</Th>
                    </>
                  )}
                  <Th>Enabled</Th>
                  <Th className="w-16">
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </THead>
              <tbody>
                {q.isPending ? (
                  <TableSkeletonRows rows={3} cols={cols} />
                ) : q.data.length === 0 ? (
                  <TableMessageRow cols={cols}>
                    <EmptyState title="No species yet" description="Add the species accepted for quarantine." icon="search" />
                  </TableMessageRow>
                ) : (
                  q.data.map((r) => (
                    <Tr key={r.species.id} className={cn(!r.species.enabled && "text-muted-foreground")}>
                      <Td>
                        <p className={cn("font-semibold", r.species.enabled ? "text-foreground" : "text-muted-foreground")}>
                          {r.species.name}
                        </p>
                        {r.species.description ? <p className="text-[13px] text-muted-foreground">{r.species.description}</p> : null}
                      </Td>
                      {API ? null : (
                        <>
                          <Td className="whitespace-nowrap">
                            <Link href={templateHref(r.species.checklistTemplateId)} className="font-semibold text-link hover:underline">
                              {r.templateName}
                              {r.templateVersion ? ` v${r.templateVersion}` : " (no live version)"}
                            </Link>
                          </Td>
                          <Td className="whitespace-nowrap">{r.species.defaultStayDays} days</Td>
                          <Td className="text-muted-foreground">{kennelTypesLabel(r.species.kennelTypes)}</Td>
                          <Td className="font-semibold tabular-nums">{r.activeAnimals}</Td>
                        </>
                      )}
                      <Td>
                        <Switch
                          checked={r.species.enabled}
                          aria-label={`${r.species.name} enabled`}
                          onCheckedChange={(c) => (c ? toggle.mutate({ id: r.species.id, enabled: true }) : setDisabling(r))}
                        />
                      </Td>
                      <Td align="right">
                        <ActionMenu
                          label={`Actions for ${r.species.name}`}
                          items={[
                            !API && { label: "Edit species", icon: Pencil, onSelect: () => setEditing(r) },
                            !API &&
                              Boolean(r.species.checklistTemplateId) && {
                                label: "View checklist",
                                icon: ClipboardList,
                                href: templateHref(r.species.checklistTemplateId),
                              },
                            r.species.enabled
                              ? { label: "Disable species…", icon: Ban, destructive: true, onSelect: () => setDisabling(r) }
                              : {
                                  label: "Enable species",
                                  icon: Power,
                                  onSelect: () => toggle.mutate({ id: r.species.id, enabled: true }),
                                },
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
      <Note>
        {API
          ? "New arrivals use the stay species (Dog, Cat or Other) defined by the API; this list is the pet species reference data."
          : "Species names also help the AI match animals. Renaming one keeps existing records."}
      </Note>

      {adding && API ? <ApiSpeciesDialog onClose={() => setAdding(false)} /> : null}
      {adding && !API ? <AddSpeciesDialog onClose={() => setAdding(false)} /> : null}
      {editing ? <EditSpeciesDrawer key={editing.species.id} row={editing} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={disabling !== null}
        onOpenChange={(o) => !o && setDisabling(null)}
        icon={<span className="text-lg font-bold">!</span>}
        title={`Disable ${disabling?.species.name ?? "species"}?`}
        description={
          API
            ? "It disappears from New arrival. Animals already in care are not affected."
            : `It disappears from New arrival. ${disabling?.activeAnimals ?? 0} ${disabling?.activeAnimals === 1 ? "animal" : "animals"} already in care are not affected.`
        }
        confirmLabel="Disable"
        destructive
        loading={toggle.isPending}
        onConfirm={() => disabling && toggle.mutate({ id: disabling.species.id, enabled: false })}
      />
    </SettingsPage>
  )
}

const STAY = z
  .number({ message: "Enter the default stay." })
  .int("Whole days only.")
  .min(1, "Default stay must be 1–180 days.")
  .max(180, "Default stay must be 1–180 days.")

const schema = z.object({
  name: z.string().trim().min(1, "Enter the species name."),
  description: z.string(),
  checklistTemplateId: z.string().min(1, "Pick an inspection checklist."),
  defaultStayDays: STAY,
  kennelTypes: z.array(z.enum(KENNEL_TYPES as [KennelType, ...KennelType[]])).min(1, "Pick at least one kennel type."),
})
type Values = z.infer<typeof schema>
const FIELDS = ["name", "description", "checklistTemplateId", "defaultStayDays", "kennelTypes"] as const

function useDailyTemplates() {
  const q = useQuery({ queryKey: settingsKeys.templates, queryFn: listTemplates })
  return (q.data ?? []).filter((t) => t.template.kind === "daily")
}

/** Name, checklist, default stay and kennel types — shared by the create modal and the edit drawer. */
function SpeciesFields({ form, edit }: { form: UseFormReturn<Values>; edit?: boolean }) {
  const daily = useDailyTemplates()
  const errors = form.formState.errors
  return (
    <>
      <Field label="Name" htmlFor="sp-name" error={errors.name?.message}>
        <Input id="sp-name" aria-invalid={Boolean(errors.name) || undefined} {...form.register("name")} />
      </Field>
      {edit ? (
        <Field label="Description" htmlFor="sp-desc" hint="e.g. Rabbits, guinea pigs, birds">
          <Input id="sp-desc" {...form.register("description")} />
        </Field>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Inspection checklist" htmlFor="sp-tpl" error={errors.checklistTemplateId?.message}>
          <Controller
            control={form.control}
            name="checklistTemplateId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="sp-tpl" className="w-full" aria-invalid={Boolean(errors.checklistTemplateId) || undefined}>
                  <SelectValue placeholder="Pick a checklist" />
                </SelectTrigger>
                <SelectContent>
                  {daily.map((t) => (
                    <SelectItem key={t.template.id} value={t.template.id}>
                      {t.template.name}
                      {t.live ? ` v${t.live}` : " (draft only)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field label="Default stay (days)" htmlFor="sp-stay" error={errors.defaultStayDays?.message}>
          <Input
            id="sp-stay"
            type="number"
            min={1}
            max={180}
            aria-invalid={Boolean(errors.defaultStayDays) || undefined}
            {...form.register("defaultStayDays", { valueAsNumber: true })}
          />
        </Field>
      </div>
      <Field label="Kennel type" error={errors.kennelTypes?.message}>
        <Controller
          control={form.control}
          name="kennelTypes"
          render={({ field }) => (
            <TogglePills
              ariaLabel="Kennel types"
              invalid={Boolean(errors.kennelTypes)}
              options={KENNEL_TYPES.map((t) => ({ value: t, label: t }))}
              value={field.value}
              onChange={(v) => field.onChange(v as KennelType[])}
            />
          )}
        />
      </Field>
    </>
  )
}

function AddSpeciesDialog({ onClose }: { onClose: () => void }) {
  const [open, close] = useClosable(onClose)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", description: "", checklistTemplateId: "tpl-general", defaultStayDays: 30, kennelTypes: [] },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const save = useServiceMutation((v: Values) => saveSpecies(null, { ...v, enabled: true }), {
    success: (_, v) => `${v.name.trim()} added`,
    silentError: true,
    onSuccess: close,
    onError: (e) => setFormError(applyApiError(form, e, FIELDS)),
  })
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title="Add species"
      description="Shown as a choice on New arrival"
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
            Add species
          </Button>
        </>
      }
    >
      <FormError message={formError} />
      <SpeciesFields form={form} />
      <Note>New species show on New arrival straight away.</Note>
    </FormDialog>
  )
}

function EditSpeciesDrawer({ row, onClose }: { row: SpeciesRow; onClose: () => void }) {
  const [open, close] = useClosable(onClose)
  const s = row.species
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: s.name,
      description: s.description,
      checklistTemplateId: s.checklistTemplateId,
      defaultStayDays: s.defaultStayDays,
      kennelTypes: s.kennelTypes,
    },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const save = useServiceMutation((v: Values) => saveSpecies(s.id, { ...v, enabled: s.enabled }), {
    success: (_, v) => `${v.name.trim()} saved`,
    silentError: true,
    onSuccess: close,
    onError: (e) => setFormError(applyApiError(form, e, FIELDS)),
  })
  return (
    <FormDrawer
      open={open}
      onOpenChange={(o) => !o && close()}
      title={`Edit ${s.name}`}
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
      <SpeciesFields form={form} edit />
    </FormDrawer>
  )
}

/** API mode: `POST /master-data/species { name }`. */
function ApiSpeciesDialog({ onClose }: { onClose: () => void }) {
  const [open, close] = useClosable(onClose)
  const form = useForm<{ name: string }>({
    resolver: zodResolver(z.object({ name: z.string().trim().min(1, "Enter the species name.").max(60, "Keep it under 60 characters.") })),
    defaultValues: { name: "" },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const save = useServiceMutation(
    (v: { name: string }) =>
      saveSpecies(null, { name: v.name, description: "", checklistTemplateId: "", defaultStayDays: 0, kennelTypes: [], enabled: true }),
    {
      success: (_, v) => `${v.name.trim()} added`,
      silentError: true,
      onSuccess: close,
      onError: (e) => setFormError(applyApiError(form, e, ["name"])),
    }
  )
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title="Add species"
      description="New species are active straight away."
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
            Add species
          </Button>
        </>
      }
    >
      <FormError message={formError} />
      <Field label="Name" htmlFor="sp-api-name" error={form.formState.errors.name?.message}>
        <Input id="sp-api-name" aria-invalid={Boolean(form.formState.errors.name) || undefined} {...form.register("name")} />
      </Field>
    </FormDialog>
  )
}

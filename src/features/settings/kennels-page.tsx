"use client"

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { zodResolver } from "@hookform/resolvers/zod"
import { Ban, Download, Eye, Pencil, Plus, RotateCcw, SquarePlus, Upload } from "lucide-react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import { ApiNotices } from "@/components/common/api-banners"
import { ConfirmDialog } from "@/components/common/confirm-dialog"
import { FilterChips, Segmented } from "@/components/common/filters"
import { KennelCode, StatusDot } from "@/components/common/status-chip"
import { EmptyState, QueryError } from "@/components/common/states"
import { Panel } from "@/components/common/surfaces"
import { DatePicker } from "@/components/forms/date-picker"
import { Field, FormError } from "@/components/forms/field"
import { Table, TableFooter, TableMessageRow, TableScroll, TableSkeletonRows, Td, Th, THead, Tr } from "@/components/tables/data-table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { downloadCsv } from "@/lib/csv"
import { fmtDayMonth } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { isApiMode } from "@/services/api/config"
import {
  KENNEL_TYPES,
  createBlock,
  createKennel,
  importKennels,
  listKennelBlocks,
  listKennels,
  suggestKennelCode,
  updateKennel,
  type BlockSummary,
  type KennelInput,
  type KennelRow,
} from "@/services/master-data"
import { getReferenceData } from "@/services/reference"
import type { Kennel, KennelStatus, KennelType, Species } from "@/types/domain"

import { settingsKeys } from "./keys"
import { ActionMenu, FormDialog, FormDrawer, SettingsPage, TogglePills, applyApiError, useClosable, useCsvImport } from "./shared"

/**
 * API mode: kennels are read only (`GET /kennels` → code, block, active). There
 * is no endpoint to add or edit kennels or blocks, and no kennel type or species.
 */
const API = isApiMode()

const blockLabel = (b: BlockSummary) => (b.block.kind === "isolation" ? "Isolation" : b.block.code)

function toInput(k: Kennel, patch: Partial<KennelInput> = {}): KennelInput {
  return {
    code: k.code,
    blockCode: k.blockCode,
    type: k.type,
    speciesAllowed: k.speciesAllowed,
    status: k.status,
    availableFrom: k.availableFrom,
    ...patch,
  }
}

export function KennelsPage() {
  const blocksQ = useQuery({ queryKey: settingsKeys.blocks, queryFn: listKennelBlocks })
  const refQ = useQuery({ queryKey: ["reference"], queryFn: getReferenceData })
  const [selected, setSelected] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<KennelRow | null>(null)
  const [outOfService, setOutOfService] = useState<KennelRow | null>(null)
  const [blockOpen, setBlockOpen] = useState(false)
  const csv = useCsvImport(importKennels)

  const blocks = blocksQ.data ?? []
  const blockCode = selected ?? blocks[0]?.block.code ?? null
  const kennelsQ = useQuery({
    queryKey: settingsKeys.kennels(blockCode),
    queryFn: () => listKennels(blockCode as string),
    enabled: Boolean(blockCode),
  })
  const species = refQ.data?.species ?? []
  const speciesName = (id: string) => species.find((s) => s.id === id)?.name ?? id
  const total = blocks.reduce((n, b) => n + b.kennels, 0)

  const status = useServiceMutation(
    ({ row, next }: { row: KennelRow; next: KennelStatus }) =>
      updateKennel(row.kennel.code, toInput(row.kennel, { status: next, availableFrom: null })),
    {
      success: (_, v) =>
        v.next === "out_of_service" ? `${v.row.kennel.code} is out of service` : `${v.row.kennel.code} is back in service`,
      onSuccess: () => setOutOfService(null),
    }
  )

  const actions = API ? null : (
    <>
      <ActionMenu
        variant="page"
        label="More kennel actions"
        items={[
          { label: "Add block…", icon: SquarePlus, onSelect: () => setBlockOpen(true) },
          { label: "Import CSV…", icon: Upload, onSelect: csv.pick, disabled: csv.busy },
          {
            label: "Download CSV template",
            icon: Download,
            onSelect: () =>
              downloadCsv(
                "kennels-template.csv",
                ["code", "type", "species", "status"],
                [
                  ["KC4-1", "Dog run · medium", "dog", "in_service"],
                  ["KC4-2", "Cattery suite", "cat", "in_service"],
                ]
              ),
          },
        ]}
      />
      <Button onClick={() => setAdding(true)} disabled={!blockCode}>
        <Plus /> Add kennel
      </Button>
    </>
  )

  const cols = API ? 4 : 6
  const contractors = kennelsQ.data?.contractors ?? []

  return (
    <SettingsPage
      title="Kennels & rooms"
      eyebrow={blocksQ.data ? `${blocks.length} blocks · ${total} kennels` : "kennels and rooms"}
      actions={actions}
    >
      {csv.element}
      {blocksQ.error ? (
        <Panel>
          <QueryError error={blocksQ.error} onRetry={() => blocksQ.refetch()} />
        </Panel>
      ) : (
        <>
          {blocksQ.isPending ? (
            <Skeleton className="h-11 w-80 rounded-full" />
          ) : (
            <FilterChips
              ariaLabel="Kennel block"
              options={blocks.map((b) => ({ value: b.block.code, label: blockLabel(b), count: b.kennels }))}
              value={blockCode ?? ""}
              onChange={setSelected}
            />
          )}
          <ApiNotices notices={kennelsQ.data?.notices} />
          <Panel className="overflow-hidden">
            {kennelsQ.error ? (
              <QueryError error={kennelsQ.error} onRetry={() => kennelsQ.refetch()} />
            ) : (
              <TableScroll>
                <Table className={API ? "min-w-[560px]" : "min-w-[860px]"}>
                  <THead>
                    <tr>
                      <Th>Kennel</Th>
                      {API ? null : (
                        <>
                          <Th>Type</Th>
                          <Th>Species</Th>
                        </>
                      )}
                      <Th>Status</Th>
                      <Th>Current animal</Th>
                      <Th className="w-16">
                        <span className="sr-only">Actions</span>
                      </Th>
                    </tr>
                  </THead>
                  <tbody>
                    {blocksQ.isPending || kennelsQ.isPending ? (
                      <TableSkeletonRows rows={6} cols={cols} />
                    ) : kennelsQ.data.rows.length === 0 ? (
                      <TableMessageRow cols={cols}>
                        <EmptyState
                          icon="search"
                          title="No kennels in this block yet"
                          description={API ? "The API returned no kennels for this block." : "Add the first kennel or import a CSV."}
                        />
                      </TableMessageRow>
                    ) : (
                      kennelsQ.data.rows.map((r) => (
                        <Tr key={r.kennel.code}>
                          <Td>
                            <KennelCode code={r.kennel.code} />
                          </Td>
                          {API ? null : (
                            <>
                              <Td className="font-semibold whitespace-nowrap">{r.kennel.type}</Td>
                              <Td>{r.kennel.speciesAllowed.map(speciesName).join(", ")}</Td>
                            </>
                          )}
                          <Td>
                            <KennelStatus row={r} />
                          </Td>
                          <Td className="whitespace-nowrap text-muted-foreground">
                            {r.occupant
                              ? r.occupant.releaseDate
                                ? `${r.occupant.name} · out ${fmtDayMonth(r.occupant.releaseDate)}`
                                : r.occupant.name
                              : "—"}
                          </Td>
                          <Td align="right">
                            <ActionMenu
                              label={`Actions for ${r.kennel.code}`}
                              items={[
                                !API && { label: "Edit kennel", icon: Pencil, onSelect: () => setEditing(r) },
                                r.occupant && { label: "View current animal", icon: Eye, href: `/animals/${r.occupant.id}` },
                                !API &&
                                  r.kennel.status === "out_of_service" && {
                                    label: "Bring back into service",
                                    icon: RotateCcw,
                                    onSelect: () => status.mutate({ row: r, next: "in_service" }),
                                  },
                                !API &&
                                  r.kennel.status !== "out_of_service" && {
                                    label: "Take out of service…",
                                    icon: Ban,
                                    destructive: true,
                                    onSelect: () => setOutOfService(r),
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
            {!API && kennelsQ.data ? (
              <TableFooter>
                {contractors.length
                  ? `Contractor access: ${contractors.map((c) => `${c.name}${c.disabled ? " (disabled)" : ""}`).join(", ")}`
                  : "No contractors have access to this block"}
              </TableFooter>
            ) : null}
          </Panel>
        </>
      )}

      {adding ? (
        <AddKennelDialog
          blocks={blocks}
          initialBlock={blockCode}
          species={species}
          onClose={() => setAdding(false)}
          onAdded={setSelected}
        />
      ) : null}
      {editing ? <EditKennelDrawer key={editing.kennel.code} row={editing} species={species} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={outOfService !== null}
        onOpenChange={(o) => !o && setOutOfService(null)}
        icon={<span className="text-lg font-bold">!</span>}
        title={`Take ${outOfService?.kennel.code ?? "kennel"} out of service?`}
        description={
          outOfService?.occupant
            ? `${outOfService.occupant.name} is in this kennel. Move or release the animal first.`
            : "It will be hidden from New arrival until you bring it back."
        }
        confirmLabel="Take out of service"
        destructive
        confirmDisabled={Boolean(outOfService?.occupant)}
        loading={status.isPending}
        onConfirm={() => outOfService && status.mutate({ row: outOfService, next: "out_of_service" })}
      />
      <BlockDialog open={blockOpen} onOpenChange={setBlockOpen} onCreated={setSelected} />
    </SettingsPage>
  )
}

function KennelStatus({ row }: { row: KennelRow }) {
  if (row.occupant) return <StatusDot tone="success">In use</StatusDot>
  if (row.kennel.status === "cleaning")
    return (
      <StatusDot tone="warning">Cleaning{row.kennel.availableFrom ? ` · until ${fmtDayMonth(row.kennel.availableFrom)}` : ""}</StatusDot>
    )
  if (row.kennel.status === "out_of_service") return <StatusDot tone="neutral">Out of service</StatusDot>
  return <StatusDot tone="info">Free</StatusDot>
}

const speciesOptions = (species: Species[]) => species.map((s) => ({ value: s.id, label: s.name }))
const KENNEL_TYPE_ENUM = z.enum(KENNEL_TYPES as [KennelType, ...KennelType[]])
const CODE = z
  .string()
  .trim()
  .min(1, "Enter the kennel code.")
  .regex(/^[A-Za-z]{2,4}\d{0,2}-\d{1,2}$/, "Code must look like KC2-7.")

const addSchema = z.object({
  blockCode: z.string().min(1, "Pick a block."),
  code: CODE,
  type: KENNEL_TYPE_ENUM,
  speciesAllowed: z.array(z.string()).min(1, "Allow at least one species."),
})
type AddValues = z.infer<typeof addSchema>

function AddKennelDialog({
  blocks,
  initialBlock,
  species,
  onClose,
  onAdded,
}: {
  blocks: BlockSummary[]
  initialBlock: string | null
  species: Species[]
  onClose: () => void
  onAdded: (block: string) => void
}) {
  const [open, close] = useClosable(onClose)
  const startBlock = initialBlock ?? blocks[0]?.block.code ?? ""
  const isIso = (code: string) => blocks.find((b) => b.block.code === code)?.block.kind === "isolation"
  const form = useForm<AddValues>({
    resolver: zodResolver(addSchema),
    defaultValues: { blockCode: startBlock, code: "", type: isIso(startBlock) ? "Isolation room" : "Dog run · medium", speciesAllowed: [] },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const blockCode = useWatch({ control: form.control, name: "blockCode" })
  // Suggest the next free code for the chosen block.
  useEffect(() => {
    let alive = true
    if (blockCode)
      void suggestKennelCode(blockCode).then((code) => {
        if (alive && !form.getFieldState("code").isDirty) form.setValue("code", code)
      })
    return () => {
      alive = false
    }
  }, [blockCode, form])
  const save = useServiceMutation(
    (v: AddValues) => createKennel({ ...v, code: v.code.toUpperCase(), status: "in_service", availableFrom: null }),
    {
      success: (_, v) => `${v.code.toUpperCase()} added`,
      silentError: true,
      onSuccess: (_, v) => {
        onAdded(v.blockCode)
        close()
      },
      onError: (e) => setFormError(applyApiError(form, e, ["code", "type", "speciesAllowed"])),
    }
  )
  const errors = form.formState.errors
  const blockName = blocks.find((b) => b.block.code === blockCode)?.block.name

  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title="Add kennel"
      description={blockName}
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
            Add kennel
          </Button>
        </>
      }
    >
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Block" htmlFor="k-block" error={errors.blockCode?.message}>
          <Controller
            control={form.control}
            name="blockCode"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(v) => {
                  field.onChange(v)
                  form.resetField("code", { defaultValue: "" })
                  if (isIso(v)) form.setValue("type", "Isolation room")
                }}
              >
                <SelectTrigger id="k-block" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {blocks.map((b) => (
                    <SelectItem key={b.block.code} value={b.block.code}>
                      {b.block.code} · {b.block.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field label="Kennel code" htmlFor="k-code" error={errors.code?.message} hint="Next free code">
          <Input id="k-code" className="uppercase" aria-invalid={Boolean(errors.code) || undefined} {...form.register("code")} />
        </Field>
      </div>
      <Field label="Type" htmlFor="k-type" error={errors.type?.message}>
        <Controller
          control={form.control}
          name="type"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="k-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KENNEL_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </Field>
      <Field label="Species allowed" error={errors.speciesAllowed?.message}>
        <Controller
          control={form.control}
          name="speciesAllowed"
          render={({ field }) => (
            <TogglePills
              ariaLabel="Species allowed"
              invalid={Boolean(errors.speciesAllowed)}
              options={speciesOptions(species)}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </Field>
    </FormDialog>
  )
}

const editSchema = z
  .object({
    code: CODE,
    type: KENNEL_TYPE_ENUM,
    speciesAllowed: z.array(z.string()).min(1, "Allow at least one species."),
    status: z.enum(["in_service", "cleaning", "out_of_service"]),
    availableFrom: z.string(),
  })
  .refine((v) => v.status !== "cleaning" || v.availableFrom !== "", { path: ["availableFrom"], message: "Set the date cleaning finishes." })
type EditValues = z.infer<typeof editSchema>

function EditKennelDrawer({ row, species, onClose }: { row: KennelRow; species: Species[]; onClose: () => void }) {
  const [open, close] = useClosable(onClose)
  const locked = Boolean(row.occupant)
  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    defaultValues: {
      code: row.kennel.code,
      type: row.kennel.type,
      speciesAllowed: row.kennel.speciesAllowed,
      status: row.kennel.status,
      availableFrom: row.kennel.availableFrom ?? "",
    },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const save = useServiceMutation(
    (v: EditValues) =>
      updateKennel(
        row.kennel.code,
        toInput(row.kennel, {
          ...v,
          code: v.code.toUpperCase(),
          availableFrom: v.status === "cleaning" ? v.availableFrom : null,
        })
      ),
    {
      success: (_, v) => `${v.code.toUpperCase()} saved`,
      silentError: true,
      onSuccess: close,
      onError: (e) => setFormError(applyApiError(form, e, ["code", "type", "speciesAllowed", "status", "availableFrom"])),
    }
  )
  const status = useWatch({ control: form.control, name: "status" })
  const errors = form.formState.errors

  return (
    <FormDrawer
      open={open}
      onOpenChange={(o) => !o && close()}
      title={`Edit ${row.kennel.code}`}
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
      <Field
        label="Kennel code"
        htmlFor="ke-code"
        error={errors.code?.message}
        hint={locked ? "Locked while an animal is assigned." : undefined}
      >
        <Input
          id="ke-code"
          disabled={locked}
          className="uppercase"
          aria-invalid={Boolean(errors.code) || undefined}
          {...form.register("code")}
        />
      </Field>
      <Field label="Type" htmlFor="ke-type">
        <Controller
          control={form.control}
          name="type"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="ke-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KENNEL_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </Field>
      <Field label="Species allowed" error={errors.speciesAllowed?.message}>
        <Controller
          control={form.control}
          name="speciesAllowed"
          render={({ field }) => (
            <TogglePills
              ariaLabel="Species allowed"
              invalid={Boolean(errors.speciesAllowed)}
              options={speciesOptions(species)}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </Field>
      <Field
        label="Status"
        error={errors.status?.message}
        hint={
          locked
            ? `${row.occupant?.name} is in this kennel. Move or release the animal to change its status.`
            : "Out-of-service kennels are hidden from New arrival."
        }
      >
        <Controller
          control={form.control}
          name="status"
          render={({ field }) => (
            <Segmented
              ariaLabel="Status"
              className="self-start"
              size="sm"
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: "in_service", label: locked ? "In use" : "Available" },
                { value: "cleaning", label: "Cleaning", disabled: locked },
                { value: "out_of_service", label: "Out of service", disabled: locked },
              ]}
            />
          )}
        />
      </Field>
      {status === "cleaning" ? (
        <Field label="Available from" htmlFor="ke-avail" error={errors.availableFrom?.message}>
          <Controller
            control={form.control}
            name="availableFrom"
            render={({ field }) => (
              <DatePicker id="ke-avail" value={field.value} onChange={field.onChange} invalid={Boolean(errors.availableFrom)} />
            )}
          />
        </Field>
      ) : null}
    </FormDrawer>
  )
}

const blockSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Enter a block code.")
    .regex(/^[A-Za-z]{2,4}\d{0,2}$/, "Use 2–4 letters and an optional number, e.g. KC4."),
  name: z.string().trim(),
  kind: z.enum(["kennel", "isolation"]),
})
type BlockValues = z.infer<typeof blockSchema>

function BlockDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onCreated: (code: string) => void
}) {
  const form = useForm<BlockValues>({ resolver: zodResolver(blockSchema), defaultValues: { code: "", name: "", kind: "kennel" } })
  const [formError, setFormError] = useState<string | null>(null)
  const close = (o: boolean) => {
    if (!o) {
      form.reset()
      setFormError(null)
    }
    onOpenChange(o)
  }
  const save = useServiceMutation((v: BlockValues) => createBlock(v), {
    success: (_, v) => `Block ${v.code.toUpperCase()} added`,
    silentError: true,
    onSuccess: (_, v) => {
      onCreated(v.code.toUpperCase())
      close(false)
    },
    onError: (e) => setFormError(applyApiError(form, e, ["code", "name", "kind"])),
  })
  const errors = form.formState.errors
  return (
    <FormDialog
      open={open}
      onOpenChange={close}
      title="Add block"
      description="Blocks group kennels for contractor access and inspections."
      onSubmit={form.handleSubmit((v) => save.mutate(v))}
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            Add block
          </Button>
        </>
      }
    >
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" htmlFor="b-code" error={errors.code?.message} hint="e.g. KC4">
          <Input id="b-code" className="uppercase" aria-invalid={Boolean(errors.code) || undefined} {...form.register("code")} />
        </Field>
        <Field label="Kind" htmlFor="b-kind">
          <Controller
            control={form.control}
            name="kind"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="b-kind" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="kennel">Kennel block</SelectItem>
                  <SelectItem value="isolation">Isolation ward</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </Field>
      </div>
      <Field label="Name" htmlFor="b-name" hint="Leave empty for “Kennel block N”.">
        <Input id="b-name" {...form.register("name")} />
      </Field>
    </FormDialog>
  )
}

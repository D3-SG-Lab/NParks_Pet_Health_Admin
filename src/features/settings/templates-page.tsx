"use client"

import { useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowDown, ArrowUp, Copy, GripVertical, Pencil, Plus, Smartphone, Trash2 } from "lucide-react"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"

import { ConfirmDialog } from "@/components/common/confirm-dialog"
import { Segmented } from "@/components/common/filters"
import { StatusChip, StatusDot } from "@/components/common/status-chip"
import { EmptyState, QueryError } from "@/components/common/states"
import { Panel } from "@/components/common/surfaces"
import { Field, FormError } from "@/components/forms/field"
import { Table, TableMessageRow, TableScroll, TableSkeletonRows, Td, Th, THead, Tr } from "@/components/tables/data-table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { errorMessage } from "@/lib/errors"
import { fmtDayMonth, fmtRelative } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { cn } from "@/lib/utils"
import {
  createDraft,
  createTemplate,
  discardDraft,
  listSpecies,
  listTemplates,
  publishDraft,
  saveDraftItems,
  type TemplateListItem,
} from "@/services/master-data"
import type { ChecklistItem, ChecklistTemplateVersion } from "@/types/domain"

import { settingsKeys } from "./keys"
import { MobilePreviewDialog } from "./mobile-preview"
import { ActionMenu, FormDialog, FormDrawer, Note, SettingsPage, applyApiError, useClosable } from "./shared"
import { INPUT_LABEL, TemplateItemDialog } from "./template-item-dialog"

type View = "draft" | "live"

interface VersionRow {
  item: TemplateListItem
  version: ChecklistTemplateVersion
  view: View
}

const itemCount = (items: ChecklistItem[]) => items.reduce((n, i) => n + Math.max(1, i.rows.length), 0)

function versionOf(item: TemplateListItem, view: View): ChecklistTemplateVersion | undefined {
  return item.template.versions.find((v) => v.status === view)
}

/** One table row per draft and live version (draft first), as in the design. */
function versionRows(list: TemplateListItem[]): VersionRow[] {
  return list.flatMap((item) =>
    (["draft", "live"] as const).flatMap((view) => {
      const version = versionOf(item, view)
      return version ? [{ item, version, view }] : []
    })
  )
}

/** `tpl-dog` opens the draft (if any); `tpl-dog@live` opens the live version. */
function parseSelection(param: string | null, list: TemplateListItem[]): { item: TemplateListItem; view: View } | null {
  if (!param) return null
  const [id, suffix] = param.split("@")
  const item = list.find((t) => t.template.id === id)
  if (!item) return null
  const view: View = suffix === "live" && item.live !== null ? "live" : item.draft !== null ? "draft" : "live"
  return versionOf(item, view) ? { item, view } : null
}

const optionSummary = (i: ChecklistItem) =>
  i.input === "single" || (i.input !== "free_text" && i.options.length > 2)
    ? i.options.map((o) => o.label).join(" · ")
    : INPUT_LABEL[i.input]

export function TemplatesPage() {
  const q = useQuery({ queryKey: settingsKeys.templates, queryFn: listTemplates })
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const [creating, setCreating] = useState<{ copyFrom: TemplateListItem | null } | null>(null)
  const [preview, setPreview] = useState<VersionRow | null>(null)
  const [publishing, setPublishing] = useState<TemplateListItem | null>(null)
  const [discarding, setDiscarding] = useState<TemplateListItem | null>(null)

  const select = (key: string | null) =>
    router.replace(key ? `${pathname}?template=${encodeURIComponent(key)}` : pathname, { scroll: false })
  const selection = q.data ? parseSelection(params.get("template"), q.data) : null

  const publish = useServiceMutation((t: TemplateListItem) => publishDraft(t.template.id), {
    success: (v, t) => `${t.template.name} v${v} is live`,
    onSuccess: () => {
      setPublishing(null)
      if (selection) select(null)
    },
  })
  const discard = useServiceMutation((t: TemplateListItem) => discardDraft(t.template.id), {
    success: (_, t) => `${t.template.name} draft discarded`,
    onSuccess: () => {
      setDiscarding(null)
      if (selection?.view === "draft") select(null)
    },
  })

  const rows = q.data ? versionRows(q.data) : []
  const draft = q.data?.filter((t) => t.draft !== null).sort((a, b) => (b.draftUpdatedAt ?? "").localeCompare(a.draftUpdatedAt ?? ""))[0]
  const draftVersion = draft ? versionOf(draft, "draft") : undefined
  const changes = draftVersion?.items.filter((i) => i.changeNote) ?? []

  return (
    <SettingsPage
      title="Checklist templates"
      eyebrow="AM and PM inspection items"
      mock="Checklist templates"
      actions={
        <Button onClick={() => setCreating({ copyFrom: null })}>
          <Plus /> New template
        </Button>
      }
    >
      {draft && draftVersion ? (
        <section
          aria-label="Draft ready to review"
          className="flex flex-col gap-4 rounded-2xl border border-warning-border bg-warning-soft/60 px-6 py-5 sm:flex-row sm:items-center"
        >
          <StatusChip tone="warning" className="self-start sm:self-center">
            Draft
          </StatusChip>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-foreground">
              {draft.template.name} v{draftVersion.version} is ready to review
            </p>
            <p className="text-[13px] text-muted-foreground">
              {changes.length
                ? `${changes.length} change${changes.length === 1 ? "" : "s"}: ${changes
                    .slice(0, 2)
                    .map((i) => `${i.label} · ${i.changeNote}`)
                    .join("; ")}${changes.length > 2 ? "…" : ""}. `
                : ""}
              Publishing affects new inspections only.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => select(draft.template.id)}>
              Open draft
            </Button>
            <Button onClick={() => setPublishing(draft)}>Publish v{draftVersion.version}</Button>
          </div>
        </section>
      ) : null}

      <Panel className="overflow-hidden">
        {q.error ? (
          <QueryError error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <TableScroll>
            <Table className="min-w-[760px]">
              <THead>
                <tr>
                  <Th>Template</Th>
                  <Th>Version</Th>
                  <Th>Status</Th>
                  <Th>Items</Th>
                  <Th>Last updated</Th>
                  <Th className="w-16">
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </THead>
              <tbody>
                {q.isPending ? (
                  <TableSkeletonRows rows={5} cols={6} />
                ) : rows.length === 0 ? (
                  <TableMessageRow cols={6}>
                    <EmptyState icon="search" title="No templates yet" description="Create one to get started." />
                  </TableMessageRow>
                ) : (
                  rows.map((r) => {
                    const t = r.item.template
                    const key = `${t.id}@${r.view}`
                    return (
                      <Tr key={key} onClick={() => select(key)}>
                        <Td className="font-semibold whitespace-nowrap">{t.name}</Td>
                        <Td>
                          <StatusChip tone="neutral">v{r.version.version}</StatusChip>
                        </Td>
                        <Td>
                          {r.view === "draft" ? <StatusDot tone="warning">Draft</StatusDot> : <StatusDot tone="success">Live</StatusDot>}
                        </Td>
                        <Td className="tabular-nums">{itemCount(r.version.items)}</Td>
                        <Td className="whitespace-nowrap text-muted-foreground">
                          {r.view === "draft"
                            ? fmtRelative(r.version.updatedAt)
                            : fmtDayMonth(r.version.publishedAt ?? r.version.updatedAt)}
                        </Td>
                        <Td align="right">
                          <span onClick={(e) => e.stopPropagation()}>
                            <ActionMenu
                              label={`Actions for ${t.name} v${r.version.version}`}
                              items={[
                                { label: "Open editor", icon: Pencil, onSelect: () => select(key) },
                                {
                                  label: "Duplicate",
                                  icon: Copy,
                                  disabled: r.item.live === null,
                                  onSelect: () => setCreating({ copyFrom: r.item }),
                                },
                                { label: "Preview on mobile", icon: Smartphone, onSelect: () => setPreview(r) },
                                r.view === "draft" &&
                                  r.item.live !== null && {
                                    label: "Discard draft…",
                                    icon: Trash2,
                                    destructive: true,
                                    onSelect: () => setDiscarding(r.item),
                                  },
                              ]}
                            />
                          </span>
                        </Td>
                      </Tr>
                    )
                  })
                )}
              </tbody>
            </Table>
          </TableScroll>
        )}
      </Panel>

      {selection ? (
        <TemplateDrawer
          key={`${selection.item.template.id}@${selection.view}`}
          item={selection.item}
          view={selection.view}
          onClose={() => select(null)}
          onOpen={select}
          onPublish={() => setPublishing(selection.item)}
          onPreview={(version) => setPreview({ item: selection.item, version, view: selection.view })}
        />
      ) : null}
      {creating ? (
        <NewTemplateDialog
          list={q.data ?? []}
          copyFrom={creating.copyFrom}
          onClose={() => setCreating(null)}
          onCreated={(id) => select(id)}
        />
      ) : null}
      <MobilePreviewDialog
        open={preview !== null}
        onOpenChange={(o) => !o && setPreview(null)}
        title={
          preview ? (preview.item.template.kind === "daily" ? `${preview.item.template.name} inspection` : preview.item.template.name) : ""
        }
        items={preview?.version.items ?? []}
      />
      <ConfirmDialog
        open={publishing !== null}
        onOpenChange={(o) => !o && setPublishing(null)}
        title={`Publish ${publishing?.template.name ?? ""} v${publishing?.draft ?? ""}?`}
        description={`New inspections use v${publishing?.draft ?? ""} straight away on mobile and web.${publishing?.live ? ` Inspections already recorded keep v${publishing.live}.` : ""}`}
        confirmLabel={`Publish v${publishing?.draft ?? ""}`}
        loading={publish.isPending}
        onConfirm={() => publishing && publish.mutate(publishing)}
      />
      <ConfirmDialog
        open={discarding !== null}
        onOpenChange={(o) => !o && setDiscarding(null)}
        icon={<span className="text-lg font-bold">!</span>}
        title={`Discard ${discarding?.template.name ?? ""} v${discarding?.draft ?? ""} draft?`}
        description={`All draft changes are lost. v${discarding?.live ?? ""} stays live.`}
        confirmLabel="Discard draft"
        destructive
        loading={discard.isPending}
        onConfirm={() => discarding && discard.mutate(discarding)}
      />
    </SettingsPage>
  )
}

function TemplateDrawer({
  item,
  view,
  onClose,
  onOpen,
  onPublish,
  onPreview,
}: {
  item: TemplateListItem
  view: View
  onClose: () => void
  onOpen: (key: string) => void
  onPublish: () => void
  onPreview: (version: ChecklistTemplateVersion) => void
}) {
  const [open, close] = useClosable(onClose)
  const t = item.template
  const version = versionOf(item, view) as ChecklistTemplateVersion
  const live = versionOf(item, "live")
  const editable = view === "draft"
  const items = version.items
  const [editing, setEditing] = useState<{ item: ChecklistItem | null } | null>(null)
  const [itemError, setItemError] = useState<string | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)

  const saveItems = useServiceMutation((next: ChecklistItem[]) => saveDraftItems(t.id, next), {
    silentError: true,
    onSuccess: () => setEditing(null),
    onError: (e) => setItemError(errorMessage(e)),
  })
  const reorder = useServiceMutation((next: ChecklistItem[]) => saveDraftItems(t.id, next))
  const draftFromLive = useServiceMutation(() => createDraft(t.id), {
    success: `Draft created from v${live?.version ?? ""}`,
    onSuccess: () => onOpen(t.id),
  })
  const sections = Array.from(new Set(items.map((i) => i.section)))
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return
    const next = [...items]
    const [moved] = next.splice(from, 1)
    // Keep items inside their section's group: adopt the section of the target neighbour.
    next.splice(to, 0, { ...moved, section: items[to].section })
    reorder.mutate(next)
  }

  return (
    <>
      <FormDrawer
        open={open}
        onOpenChange={(o) => !o && close()}
        title={`${editable ? "Edit" : "View"} ${t.name} v${version.version}`}
        description={
          editable
            ? live
              ? `Draft based on v${live.version} · ${t.sessions}`
              : `New template · ${t.sessions}`
            : `Live since ${version.publishedAt ? fmtDayMonth(version.publishedAt) : "—"} · ${t.sessions}`
        }
        footer={
          <>
            <Button type="button" variant="outline" className="mr-auto" onClick={() => onPreview(version)}>
              <Smartphone /> Preview
            </Button>
            <Button type="button" variant="outline" onClick={close}>
              {editable ? "Cancel" : "Close"}
            </Button>
            {editable ? (
              <Button type="button" onClick={onPublish}>
                Publish
              </Button>
            ) : item.draft !== null ? (
              <Button type="button" onClick={() => onOpen(t.id)}>
                Open v{item.draft} draft
              </Button>
            ) : (
              <Button type="button" loading={draftFromLive.isPending} onClick={() => draftFromLive.mutate()}>
                Edit as new draft
              </Button>
            )}
          </>
        }
      >
        <Field label="Name" htmlFor="tpl-name" hint="Template names can’t be changed after creation.">
          <Input id="tpl-name" value={t.name} readOnly disabled />
        </Field>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Items · {itemCount(items)}</p>
          <ul className="space-y-1.5">
            {items.map((it, index) => (
              <li
                key={it.id}
                draggable={editable}
                onDragStart={() => setDragIndex(index)}
                onDragOver={(e) => {
                  if (dragIndex !== null) e.preventDefault()
                }}
                onDragEnd={() => setDragIndex(null)}
                onDrop={(e) => {
                  e.preventDefault()
                  if (dragIndex !== null) move(dragIndex, index)
                  setDragIndex(null)
                }}
                className={cn(
                  "group flex items-center gap-2 rounded-xl bg-muted px-2.5 py-2",
                  it.changeNote && editable && "bg-info-soft",
                  dragIndex === index && "opacity-50"
                )}
              >
                {editable ? <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground" aria-hidden /> : null}
                <div className="min-w-0 flex-1">
                  {editable ? (
                    <button
                      type="button"
                      className="block max-w-full truncate text-left text-sm font-semibold hover:underline focus-visible:underline focus-visible:outline-none"
                      onClick={() => {
                        setItemError(null)
                        setEditing({ item: it })
                      }}
                    >
                      {it.label}
                    </button>
                  ) : (
                    <p className="truncate text-sm font-semibold">{it.label}</p>
                  )}
                  {it.changeNote && editable ? <p className="truncate text-xs text-info">{it.changeNote}</p> : null}
                  {it.rows.length && it.rows.join(" · ") !== it.label ? (
                    <p className="truncate text-xs text-muted-foreground">{it.rows.join(" · ")}</p>
                  ) : null}
                </div>
                <span className="max-w-[45%] truncate text-right text-xs text-muted-foreground">{optionSummary(it)}</span>
                {editable ? (
                  <span className="flex flex-col">
                    <button
                      type="button"
                      className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                      onClick={() => move(index, index - 1)}
                      disabled={index === 0 || reorder.isPending}
                      aria-label={`Move ${it.label} up`}
                    >
                      <ArrowUp className="size-3" />
                    </button>
                    <button
                      type="button"
                      className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                      onClick={() => move(index, index + 1)}
                      disabled={index === items.length - 1 || reorder.isPending}
                      aria-label={`Move ${it.label} down`}
                    >
                      <ArrowDown className="size-3" />
                    </button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {items.length === 0 ? <p className="text-sm text-muted-foreground">No items yet.</p> : null}
          {editable ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setItemError(null)
                setEditing({ item: null })
              }}
            >
              <Plus /> Add item
            </Button>
          ) : null}
        </div>
        {editable ? <Note tone="warning">Publishing applies to new inspections only.</Note> : null}
      </FormDrawer>
      {editing ? (
        <TemplateItemDialog
          item={editing.item}
          sections={sections}
          saving={saveItems.isPending}
          serverError={itemError}
          onClose={() => setEditing(null)}
          onSave={(saved) => {
            setItemError(null)
            saveItems.mutate(editing.item ? items.map((x) => (x.id === saved.id ? saved : x)) : [...items, saved])
          }}
          onDelete={editing.item ? () => saveItems.mutate(items.filter((x) => x.id !== editing.item?.id)) : undefined}
        />
      ) : null}
    </>
  )
}

const newSchema = z.object({
  name: z.string().trim().min(1, "Enter a template name."),
  kind: z.enum(["daily", "arrival"]),
  appliesTo: z.string(),
  copyFrom: z.string(),
})
type NewValues = z.infer<typeof newSchema>

function NewTemplateDialog({
  list,
  copyFrom,
  onClose,
  onCreated,
}: {
  list: TemplateListItem[]
  copyFrom: TemplateListItem | null
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const [open, close] = useClosable(onClose)
  const speciesQ = useQuery({ queryKey: settingsKeys.species, queryFn: listSpecies })
  const appliesOptions = Array.from(
    new Set([...(speciesQ.data ?? []).map((s) => s.species.name), "All species", copyFrom?.template.appliesTo ?? ""])
  ).filter(Boolean)
  const form = useForm<NewValues>({
    resolver: zodResolver(newSchema),
    defaultValues: copyFrom
      ? { name: "", kind: copyFrom.template.kind, appliesTo: copyFrom.template.appliesTo, copyFrom: copyFrom.template.id }
      : { name: "", kind: "daily", appliesTo: "All species", copyFrom: "none" },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const create = useServiceMutation((v: NewValues) => createTemplate({ ...v, copyFrom: v.copyFrom === "none" ? null : v.copyFrom }), {
    success: (_, v) => `${v.name.trim()} v1 draft created`,
    silentError: true,
    onSuccess: (id) => {
      onCreated(id)
      close()
    },
    onError: (e) => setFormError(applyApiError(form, e, ["name"])),
  })
  const errors = form.formState.errors
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title={copyFrom ? `Duplicate ${copyFrom.template.name}` : "New template"}
      description="Start from a copy to save time"
      onSubmit={form.handleSubmit((v) => {
        setFormError(null)
        create.mutate(v)
      })}
      footer={
        <>
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={create.isPending}>
            New template
          </Button>
        </>
      }
    >
      <FormError message={formError} />
      <Field label="Name" htmlFor="nt-name" error={errors.name?.message}>
        <Input id="nt-name" placeholder="e.g. Dog · post-op" aria-invalid={Boolean(errors.name) || undefined} {...form.register("name")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Species" htmlFor="nt-species">
          <Controller
            control={form.control}
            name="appliesTo"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="nt-species" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {appliesOptions.map((o) => (
                    <SelectItem key={o} value={o}>
                      {o}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field label="Start from" htmlFor="nt-copy">
          <Controller
            control={form.control}
            name="copyFrom"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="nt-copy" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Start empty</SelectItem>
                  {list
                    .filter((t) => t.live !== null)
                    .map((t) => (
                      <SelectItem key={t.template.id} value={t.template.id}>
                        Copy of {t.template.name} v{t.live}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
      </div>
      <Field label="Sessions">
        <Controller
          control={form.control}
          name="kind"
          render={({ field }) => (
            <Segmented
              ariaLabel="Sessions"
              className="self-start"
              size="sm"
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: "daily", label: "AM + PM" },
                { value: "arrival", label: "Arrival only" },
              ]}
            />
          )}
        />
      </Field>
    </FormDialog>
  )
}

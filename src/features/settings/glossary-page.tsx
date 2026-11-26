"use client"

import { useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { zodResolver } from "@hookform/resolvers/zod"
import { Download, Pencil, Plus, Trash2, Upload } from "lucide-react"
import { Controller, useForm, type UseFormReturn } from "react-hook-form"
import { z } from "zod"

import { ConfirmDialog } from "@/components/common/confirm-dialog"
import { FilterChips, SearchInput } from "@/components/common/filters"
import { StatusChip } from "@/components/common/status-chip"
import { EmptyState, QueryError } from "@/components/common/states"
import { Panel } from "@/components/common/surfaces"
import { Field, FormError } from "@/components/forms/field"
import {
  Pagination,
  Table,
  TableFooter,
  TableMessageRow,
  TableScroll,
  TableSkeletonRows,
  Td,
  Th,
  THead,
  Tr,
  rangeLabel,
} from "@/components/tables/data-table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useDebounced } from "@/hooks/use-debounced"
import { downloadCsv } from "@/lib/csv"
import { fmtDayMonth } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { GLOSSARY_CATEGORIES, deleteGlossaryTerm, importGlossary, listGlossary, saveGlossaryTerm } from "@/services/master-data"
import type { GlossaryCategory, GlossaryTerm } from "@/types/domain"

import { settingsKeys } from "./keys"
import { ActionMenu, FormDialog, FormDrawer, Note, SettingsPage, applyApiError, useClosable, useCsvImport } from "./shared"

const PAGE_SIZE = 7
const CATEGORY_ORDER: GlossaryCategory[] = ["Location", "Care", "Clinical", "Abbreviation"]

export function GlossaryPage() {
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState<GlossaryCategory | "all">("all")
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<GlossaryTerm | null>(null)
  const [deleting, setDeleting] = useState<GlossaryTerm | null>(null)
  const debounced = useDebounced(search, 250)
  const csv = useCsvImport(importGlossary)
  const q = useQuery({
    queryKey: settingsKeys.glossary(debounced, category, page),
    queryFn: () => listGlossary({ search: debounced, category, page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  })
  const del = useServiceMutation((g: GlossaryTerm) => deleteGlossaryTerm(g.id), {
    success: (_, g) => `“${g.term}” deleted`,
    onSuccess: () => setDeleting(null),
  })
  const filtered = Boolean(debounced.trim()) || category !== "all"

  return (
    <SettingsPage
      title="Glossary"
      eyebrow={q.data ? `${q.data.totalAll} terms · helps the AI read notes` : "helps the AI read notes"}
      mock="The glossary"
      actions={
        <>
          <ActionMenu
            variant="page"
            label="More glossary actions"
            items={[
              { label: "Import CSV…", icon: Upload, onSelect: csv.pick, disabled: csv.busy },
              {
                label: "Download CSV template",
                icon: Download,
                onSelect: () =>
                  downloadCsv(
                    "glossary-template.csv",
                    ["term", "meaning", "category", "example"],
                    [["run", "Outdoor exercise area attached to a dog kennel", "Location", "loose stool in run"]]
                  ),
              },
            ]}
          />
          <Button onClick={() => setAdding(true)}>
            <Plus /> Add term
          </Button>
        </>
      }
    >
      {csv.element}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <FilterChips
          ariaLabel="Category"
          options={[{ value: "all" as const, label: "All" }, ...CATEGORY_ORDER.map((c) => ({ value: c, label: c }))]}
          value={category}
          onChange={(c) => {
            setCategory(c)
            setPage(1)
          }}
        />
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v)
            setPage(1)
          }}
          placeholder="Search terms"
          className="w-full lg:w-[400px]"
        />
      </div>
      <Panel className="overflow-hidden">
        {q.error ? (
          <QueryError error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <>
            <TableScroll>
              <Table className="min-w-[760px]">
                <THead>
                  <tr>
                    <Th>Term</Th>
                    <Th>Meaning</Th>
                    <Th>Category</Th>
                    <Th>Updated</Th>
                    <Th className="w-16">
                      <span className="sr-only">Actions</span>
                    </Th>
                  </tr>
                </THead>
                <tbody>
                  {q.isPending ? (
                    <TableSkeletonRows rows={PAGE_SIZE} cols={5} />
                  ) : q.data.terms.length === 0 ? (
                    <TableMessageRow cols={5}>
                      <EmptyState
                        icon="search"
                        title={filtered ? "No terms match" : "No terms yet"}
                        description={filtered ? "Try another word or category." : "Add the first term or import a CSV."}
                        action={
                          filtered ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSearch("")
                                setCategory("all")
                              }}
                            >
                              Clear filters
                            </Button>
                          ) : null
                        }
                      />
                    </TableMessageRow>
                  ) : (
                    q.data.terms.map((g) => (
                      <Tr key={g.id}>
                        <Td className="font-semibold whitespace-nowrap">{g.term}</Td>
                        <Td className="max-w-[560px] py-3 text-muted-foreground">{g.meaning}</Td>
                        <Td>
                          <StatusChip tone="neutral">{g.category}</StatusChip>
                        </Td>
                        <Td className="whitespace-nowrap text-muted-foreground">{fmtDayMonth(g.updatedAt)}</Td>
                        <Td align="right">
                          <ActionMenu
                            label={`Actions for ${g.term}`}
                            items={[
                              { label: "Edit term", icon: Pencil, onSelect: () => setEditing(g) },
                              { label: "Delete term…", icon: Trash2, destructive: true, onSelect: () => setDeleting(g) },
                            ]}
                          />
                        </Td>
                      </Tr>
                    ))
                  )}
                </tbody>
              </Table>
            </TableScroll>
            {q.data && q.data.pages > 1 ? (
              <TableFooter>
                <span>{rangeLabel(q.data.page, PAGE_SIZE, q.data.total, "terms")}</span>
                <Pagination page={q.data.page} pages={q.data.pages} onPage={setPage} />
              </TableFooter>
            ) : null}
          </>
        )}
      </Panel>

      {adding ? <AddTermDialog onClose={() => setAdding(false)} /> : null}
      {editing ? <EditTermDrawer key={editing.id} term={editing} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        icon={<span className="text-lg font-bold">!</span>}
        title={`Delete “${deleting?.term ?? ""}”?`}
        description="The AI will no longer recognise this term. This cannot be undone."
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting)}
      />
    </SettingsPage>
  )
}

const schema = z.object({
  term: z.string().trim().min(1, "Enter the term."),
  meaning: z.string().trim().min(1, "Enter the meaning."),
  category: z.enum(["Location", "Care", "Abbreviation", "Clinical"]),
  example: z.string(),
})
type Values = z.infer<typeof schema>
const FIELDS = ["term", "meaning", "category", "example"] as const

function TermFields({ form }: { form: UseFormReturn<Values> }) {
  const errors = form.formState.errors
  return (
    <>
      <Field label="Term" htmlFor="gl-term" error={errors.term?.message}>
        <Input id="gl-term" aria-invalid={Boolean(errors.term) || undefined} {...form.register("term")} />
      </Field>
      <Field label="Meaning" htmlFor="gl-meaning" error={errors.meaning?.message}>
        <Textarea id="gl-meaning" rows={3} aria-invalid={Boolean(errors.meaning) || undefined} {...form.register("meaning")} />
      </Field>
      <Field label="Category" htmlFor="gl-category">
        <Controller
          control={form.control}
          name="category"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="gl-category" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GLOSSARY_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </Field>
      <Field label="Example phrase" htmlFor="gl-example" hint="How officers use it in a note.">
        <Input id="gl-example" {...form.register("example")} />
      </Field>
    </>
  )
}

function AddTermDialog({ onClose }: { onClose: () => void }) {
  const [open, close] = useClosable(onClose)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { term: "", meaning: "", category: "Clinical", example: "" },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const save = useServiceMutation((v: Values) => saveGlossaryTerm(null, v), {
    success: (_, v) => `“${v.term.trim()}” added`,
    silentError: true,
    onSuccess: close,
    onError: (e) => setFormError(applyApiError(form, e, FIELDS)),
  })
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title="Add term"
      description="Helps the AI understand officer notes"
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
            Add term
          </Button>
        </>
      }
    >
      <FormError message={formError} />
      <TermFields form={form} />
      <Note>The AI picks up new terms on its next run.</Note>
    </FormDialog>
  )
}

function EditTermDrawer({ term, onClose }: { term: GlossaryTerm; onClose: () => void }) {
  const [open, close] = useClosable(onClose)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { term: term.term, meaning: term.meaning, category: term.category, example: term.example },
  })
  const [formError, setFormError] = useState<string | null>(null)
  const save = useServiceMutation((v: Values) => saveGlossaryTerm(term.id, v), {
    success: (_, v) => `“${v.term.trim()}” saved`,
    silentError: true,
    onSuccess: close,
    onError: (e) => setFormError(applyApiError(form, e, FIELDS)),
  })
  return (
    <FormDrawer
      open={open}
      onOpenChange={(o) => !o && close()}
      title={`Edit “${term.term}”`}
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
      <TermFields form={form} />
    </FormDrawer>
  )
}

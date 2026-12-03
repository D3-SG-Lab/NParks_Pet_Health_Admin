"use client"

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQuery } from "@tanstack/react-query"
import { ArrowRight, CircleCheck, CircleX, Download, FolderOpen, MoreHorizontal, UserRound } from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"

import { AiSummaryCard } from "@/components/common/ai-card"
import { DemoDataBanner } from "@/components/common/api-banners"
import { AnimalAvatar } from "@/components/common/avatars"
import { EvidenceViewer, MediaThumb } from "@/components/common/evidence"
import { BackLink } from "@/components/common/page-header"
import { PanelSkeleton, QueryError } from "@/components/common/states"
import { StatusChip } from "@/components/common/status-chip"
import { Panel } from "@/components/common/surfaces"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { usePermission, useUser } from "@/hooks/use-session"
import { todayISO } from "@/lib/clock"
import { fmtDateTime, fmtDayMonth, fmtShortDateTime } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { cn } from "@/lib/utils"
import { addCaseNote, assignCase, CLOSE_REASON_LABEL, getCase, setCaseStatus, setFollowUpDone, type CaseDetail } from "@/services/cases"
import { listAssignees } from "@/services/dashboard"
import { getReferenceData } from "@/services/reference"
import type { MediaRef } from "@/types/domain"

import { dueLabel } from "./case-helpers"
import { CloseCaseDialog, ReopenCaseDialog } from "./case-dialogs"
import { FollowUpDialog } from "./follow-up-dialog"

const noteSchema = z.object({
  text: z.string().trim().min(2, "Write a note before posting.").max(2000, "Notes are limited to 2,000 characters."),
})
type NoteValues = z.infer<typeof noteSchema>

/** "GI upset — soft stool" → "GI upset". */
export function caseTheme(title: string): string {
  return title.split(/\s+[—-]\s+|,/)[0]
}

function AssignSelect({ detail, canEdit, triggerRef }: { detail: CaseDetail; canEdit: boolean; triggerRef: React.Ref<HTMLButtonElement> }) {
  const assignees = useQuery({
    queryKey: ["assignees", detail.animal.id],
    queryFn: () => listAssignees(detail.animal.id),
    enabled: canEdit,
  })
  const options = useMemo(() => {
    const list = (assignees.data ?? []).filter((a) => a.role !== "contractor")
    if (detail.case.assigneeId && !list.some((a) => a.id === detail.case.assigneeId))
      list.unshift({ id: detail.case.assigneeId, name: detail.assigneeName, role: "" })
    return list
  }, [assignees.data, detail.case.assigneeId, detail.assigneeName])
  const mutation = useServiceMutation((id: string) => assignCase(detail.case.id, id), {
    success: (_d, id) => `Case assigned to ${options.find((o) => o.id === id)?.name.replace(" (you)", "") ?? "user"}`,
  })
  const disabled = !canEdit || detail.case.status === "closed"
  return (
    <div>
      <p id={`assign-${detail.case.id}`} className="mb-2 text-[15px] font-bold">
        Assigned to
      </p>
      {disabled ? (
        <p className={cn("text-[15px] font-semibold", !detail.case.assigneeId && "text-warning")}>
          {detail.case.assigneeId ? detail.assigneeName : "Unassigned"}
        </p>
      ) : (
        <Select value={detail.case.assigneeId ?? ""} onValueChange={(v) => mutation.mutate(v)} disabled={mutation.isPending}>
          <SelectTrigger ref={triggerRef} className="w-full" aria-labelledby={`assign-${detail.case.id}`}>
            <SelectValue placeholder="Unassigned" />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.id} value={o.id}>
                {o.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}

function FollowUpList({ detail, canEdit }: { detail: CaseDetail; canEdit: boolean }) {
  const toggle = useServiceMutation((v: { id: string; done: boolean }) => setFollowUpDone(detail.case.id, v.id, v.done), {
    success: (_d, v) => (v.done ? "Follow-up done" : "Follow-up reopened"),
  })
  const today = todayISO()
  if (detail.followUps.length === 0) return <p className="text-[15px] text-muted-foreground">No follow-ups yet.</p>
  return (
    <ul className="space-y-2.5">
      {detail.followUps.map((f) => {
        const dueToday = !f.done && f.dueAt.startsWith(today)
        return (
          <li
            key={f.id}
            className={cn(
              "flex items-center gap-3.5 rounded-xl px-4 py-3.5",
              f.done ? "bg-subtle" : f.overdue ? "bg-destructive-tile" : dueToday ? "bg-warning-tile" : "bg-subtle"
            )}
          >
            <Checkbox
              checked={f.done}
              disabled={!canEdit || detail.case.status === "closed" || toggle.isPending}
              onCheckedChange={(v) => toggle.mutate({ id: f.id, done: v === true })}
              aria-label={`${f.done ? "Reopen" : "Complete"} follow-up: ${f.action}`}
              className="data-checked:border-primary data-checked:bg-primary"
            />
            <span className={cn("min-w-0 flex-1 text-[15px]", f.done ? "text-muted-foreground line-through" : "font-semibold")}>
              {f.action}
              {f.assigneeName && !f.done ? (
                <span className="ml-2 text-[13px] font-normal text-muted-foreground">{f.assigneeName}</span>
              ) : null}
            </span>
            {f.done ? (
              <span className="text-[13px] text-muted-foreground">{fmtDayMonth(f.doneAt ?? f.dueAt)}</span>
            ) : (
              <StatusChip tone={f.overdue ? "danger" : dueToday ? "warning" : "neutral"}>
                {f.overdue ? "Overdue" : `Due ${dueLabel(f.dueAt).replace(/ 23:59$/, "")}`}
              </StatusChip>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Notes({ detail }: { detail: CaseDetail }) {
  const user = useUser()
  const canPost = user.role !== "auditor" && user.role !== "admin" && !detail.live
  const form = useForm<NoteValues>({ resolver: zodResolver(noteSchema), defaultValues: { text: "" } })
  const mutation = useServiceMutation((v: NoteValues) => addCaseNote(detail.case.id, v.text), {
    success: "Note posted",
    onSuccess: () => form.reset(),
  })
  const error = form.formState.errors.text?.message
  return (
    <Panel className="p-6">
      <h2 className="text-section mb-4">Notes</h2>
      <ul className="space-y-2.5">
        {detail.notes.length === 0 ? (
          <li className="text-[15px] text-muted-foreground">
            {detail.live ? "Case notes aren’t available from the API yet." : "No notes yet."}
          </li>
        ) : null}
        {detail.notes.map((n) => (
          <li key={n.id} className="rounded-xl bg-subtle px-4 py-3">
            <p className="text-[13px]">
              <span className="font-semibold text-foreground">{n.authorName}</span>
              <span className="text-muted-foreground"> · {fmtDayMonth(n.at)}</span>
            </p>
            <p className="mt-1 text-[15px] whitespace-pre-line text-foreground">{n.text}</p>
          </li>
        ))}
      </ul>
      {canPost ? (
        <form className="mt-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          <div className="flex items-center gap-2">
            <label htmlFor={`note-${detail.case.id}`} className="sr-only">
              Add a note
            </label>
            <input
              id={`note-${detail.case.id}`}
              placeholder="Add a note…"
              aria-invalid={Boolean(error) || undefined}
              className="h-11 min-w-0 flex-1 rounded-full border border-border-strong bg-card px-4 text-[15px] outline-none focus-visible:ring-3 focus-visible:ring-link/15 aria-invalid:border-destructive"
              {...form.register("text")}
            />
            <Button type="submit" size="icon" loading={mutation.isPending} aria-label="Post note">
              {mutation.isPending ? null : <ArrowRight className="size-4" />}
            </Button>
          </div>
          {error ? (
            <p className="mt-1.5 text-[13px] text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </Panel>
  )
}

/** Case detail page. */
export function CaseDetailPage() {
  const { id } = useParams<{ id: string }>()
  return <CaseDetailView caseId={decodeURIComponent(id)} />
}

export function CaseDetailView({ caseId }: { caseId: string }) {
  const canEditRole = usePermission("cases")
  const q = useQuery({ queryKey: ["case", caseId], queryFn: () => getCase(caseId) })
  const ref = useQuery({ queryKey: ["reference"], queryFn: getReferenceData })
  const [closeOpen, setCloseOpen] = useState(false)
  const [reopenOpen, setReopenOpen] = useState(false)
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [viewer, setViewer] = useState<number | null>(null)
  const [highlight, setHighlight] = useState<string | null>(null)
  const assignRef = useRef<HTMLButtonElement>(null)
  const markReviewed = useServiceMutation(() => setCaseStatus(caseId, "open"), { success: `Case ${caseId} marked reviewed` })

  if (q.error) {
    return (
      <div className="space-y-6">
        <BackLink href="/cases" label="Cases" />
        <DemoDataBanner area="cases" />
        <Panel>
          <QueryError error={q.error} onRetry={() => void q.refetch()} title="Couldn’t load the case" />
        </Panel>
      </div>
    )
  }
  if (q.isPending) {
    return (
      <div className="space-y-6">
        <BackLink href="/cases" label="Cases" />
        <Panel>
          <PanelSkeleton lines={8} className="p-7" />
        </Panel>
      </div>
    )
  }

  const d = q.data
  const c = d.case
  const live = Boolean(d.live)
  const canEdit = canEditRole
  const open = c.status !== "closed"
  const userName = (id: string) => ref.data?.users.find((u) => u.id === id)?.name ?? ""
  const mediaSource = (m: MediaRef) => d.linked.find((l) => l.media.some((x) => x.id === m.id))?.id
  const evidence = c.evidence

  const cite = (refId: string) => {
    const el = document.getElementById(`case-linked-${refId}`)
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" })
      setHighlight(refId)
      window.setTimeout(() => setHighlight((h) => (h === refId ? null : h)), 2200)
    } else toast.info("That source isn’t linked to this case.")
  }

  return (
    <div className="space-y-6">
      <BackLink href="/cases" label="Cases" />

      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusChip tone={!open ? "neutral" : c.status === "needs_review" ? "warning" : "info"}>
              {!open ? "Closed" : c.status === "needs_review" ? "Needs review" : "Open"}
            </StatusChip>
            <span className="text-[13px] text-muted-foreground">
              {c.id} · opened {fmtDayMonth(c.openedAt)}
              {d.openedByName ? ` by ${d.openedByName}` : ""}
            </span>
          </div>
          <h1 className="mt-3 text-[28px] leading-9 font-bold tracking-[-0.02em] sm:text-[34px] sm:leading-10">{c.title}</h1>
          <Link href={`/animals/${d.animal.id}`} className="group mt-3 inline-flex items-center gap-2.5">
            <AnimalAvatar name={d.animal.name} speciesId={d.animal.speciesId} size="sm" />
            <span className="text-[15px] font-semibold group-hover:underline">{d.animal.name}</span>
            <span className="text-[13px] font-semibold text-foreground/70">{d.animal.kennelCode}</span>
          </Link>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label={`More actions for ${c.id}`}>
                <MoreHorizontal className="size-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {canEdit && open ? (
                <DropdownMenuItem onSelect={() => window.setTimeout(() => assignRef.current?.click(), 50)}>
                  <UserRound /> Reassign
                </DropdownMenuItem>
              ) : null}
              {canEdit && c.status === "needs_review" && !live ? (
                <DropdownMenuItem onSelect={() => markReviewed.mutate()}>
                  <CircleCheck /> Mark reviewed
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem asChild>
                <Link href={`/cases/${encodeURIComponent(c.id)}/report`} target="_blank" rel="noopener">
                  <Download /> Export case <span className="ml-auto text-xs text-muted-foreground">PDF</span>
                </Link>
              </DropdownMenuItem>
              {canEdit && !open && !live ? (
                <DropdownMenuItem onSelect={() => setReopenOpen(true)}>
                  <FolderOpen /> Reopen case…
                </DropdownMenuItem>
              ) : null}
              {canEdit && open ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setCloseOpen(true)}>
                    <CircleX /> Close case…
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          {canEdit && open ? <Button onClick={() => setFollowUpOpen(true)}>Add follow-up</Button> : null}
        </div>
      </div>

      {!open ? (
        <Panel className="px-6 py-4 text-[15px]">
          <p className="font-semibold">
            Closed {c.closedAt ? fmtDateTime(c.closedAt) : ""}
            {d.closedByName ? ` by ${d.closedByName}` : ""} · {CLOSE_REASON_LABEL[c.closeReason ?? "other"]}
          </p>
          {c.closeNote ? <p className="mt-1 text-muted-foreground">{c.closeNote}</p> : null}
        </Panel>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <AiSummaryCard summary={d.summary} onCite={cite} emptyText="No AI summary for this case yet." />
          <Panel className="p-6">
            <h2 className="text-section mb-4">Follow-ups</h2>
            <FollowUpList detail={d} canEdit={canEdit} />
          </Panel>
          <Panel className="p-6">
            <h2 className="text-section mb-2">Linked observations</h2>
            {d.linked.length === 0 ? (
              <p className="text-[15px] text-muted-foreground">No linked observations.</p>
            ) : (
              <ul className="divide-y divide-border">
                {d.linked.map((l) => (
                  <li
                    key={l.id}
                    id={`case-linked-${l.id}`}
                    className={cn("flex items-start gap-4 rounded-lg py-4 transition-colors", highlight === l.id && "bg-ai-soft")}
                  >
                    <span className="inline-flex h-7 shrink-0 items-center rounded-full bg-muted px-3 text-[13px] font-semibold tabular-nums">
                      {fmtDayMonth(l.at)}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[15px] text-foreground">{l.text}</p>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">
                        {[
                          l.meta.replace(" · routed by AI", "") || null,
                          l.media.length ? `${l.media.length} ${l.media.length === 1 ? "photo" : "photos"}` : null,
                          l.aiRouted ? "routed by AI" : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel className="space-y-6 p-6">
            <AssignSelect detail={d} canEdit={canEdit} triggerRef={assignRef} />
            <div>
              <p className="mb-3 text-[15px] font-bold">Evidence · {evidence.length}</p>
              {evidence.length === 0 ? (
                <p className="text-[15px] text-muted-foreground">No photos or videos attached.</p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {evidence.map((m, i) => (
                    <MediaThumb key={m.id} media={m} size="lg" onClick={() => setViewer(i)} />
                  ))}
                </div>
              )}
            </div>
          </Panel>
          <Notes detail={d} />
        </div>
      </div>

      <EvidenceViewer
        items={evidence}
        index={viewer}
        onIndexChange={setViewer}
        title={`${d.animal.kennelCode} ${d.animal.name}`}
        subtitle={(m) =>
          [fmtShortDateTime(m.at), userName(m.byUserId), mediaSource(m) ? `Observation ${mediaSource(m)}` : null]
            .filter(Boolean)
            .join(" · ")
        }
      />
      {canEdit ? (
        <>
          <CloseCaseDialog
            open={closeOpen}
            onOpenChange={setCloseOpen}
            caseId={c.id}
            animalName={d.animal.name}
            theme={caseTheme(c.title)}
          />
          {!live ? <ReopenCaseDialog open={reopenOpen} onOpenChange={setReopenOpen} caseId={c.id} /> : null}
          {followUpOpen ? (
            <FollowUpDialog
              open
              onOpenChange={setFollowUpOpen}
              mode="add"
              animal={d.animal}
              caseId={c.id}
              defaultAssigneeId={c.assigneeId}
            />
          ) : null}
        </>
      ) : null}
    </div>
  )
}

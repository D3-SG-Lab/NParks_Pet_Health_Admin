/**
 * Health cases on the real API (Case Management folder of the collection):
 *   GET   /cases                 list (scope applied by the API)
 *   GET   /cases/{caseNumber}    detail (+ AI summary text, pending observation)
 *   PATCH /cases/{caseNumber}    assignee and/or full follow-up list
 *   POST  /cases/{caseNumber}/close
 *
 * Fields the API doesn't have stay empty: case notes, follow-up assignees
 * (the case assignee is shown) and reopen (only possible by routing an
 * observation with `reopen-case`, see ./triage.ts).
 */
import { stayProgress, todayISO, toISODateTime } from "@/lib/clock"
import { ApiError } from "@/lib/errors"
import type { AiSummary, CaseStatus, CloseReason, FollowUp, HealthCase, MediaRef } from "@/types/domain"

import { casesApi as liveCasesApi } from "../api/api-client"
import { isDemoData } from "../api/config"
import type { CaseDetailDto, CaseEventDto, CaseFollowUpDto, CaseListItemDto, HealthCaseDto } from "../api/types"
import type { CaseDetail, CaseFilter, CaseListItem, FollowUpInput, LinkedEvent } from "../cases"
import type { NextAction } from "../derive"
import { getSessionUserId } from "@/stores/session-store"
import { staffRef } from "./mappers"
import { demoCasesApi } from "./demo/cases"
import { toAnimalFromMedication } from "./medication"

/** The case endpoints, or their local demo stand-in (NEXT_PUBLIC_CASES_DATA=demo). */
const api = () => (isDemoData("cases") ? demoCasesApi : liveCasesApi)
const casesApi: typeof liveCasesApi = {
  list: () => api().list(),
  get: (id) => api().get(id),
  patch: (id, body) => api().patch(id, body),
  close: (id, body) => api().close(id, body),
}

/** The signed-in AQC staff member as a "staff-<id>" ref (session ids look like "api-aqc_staff-5"). */
export function myStaffRef(): string | null {
  const m = /^api-aqc_staff-(\d+)$/.exec(getSessionUserId() ?? "")
  return m ? `staff-${m[1]}` : null
}

/** epoch ms → local "YYYY-MM-DDTHH:mm:ss". */
export const fromEpoch = (ms: number | null | undefined) => (ms ? toISODateTime(new Date(ms)) : null)

/** API case status → app status. The collection shows "open" and "closed"; review states map to "Needs review". */
export function caseStatusOf(status: string): CaseStatus {
  const s = status.toLowerCase()
  if (s === "closed") return "closed"
  if (s.includes("review") || s === "awaiting-confirmation") return "needs_review"
  return "open"
}

const CLOSE_REASONS: CloseReason[] = ["resolved", "released", "duplicate", "other"]
const closeReasonOf = (r: string | null): CloseReason | null =>
  r ? (CLOSE_REASONS.includes(r as CloseReason) ? (r as CloseReason) : "other") : null

/** Follow-ups only carry a due date; they count as overdue after that day. */
const dueAtOf = (date: string) => `${date}T23:59:00`
const followUpId = (f: CaseFollowUpDto, i: number) => (f.id != null ? `fu-${f.id}` : `fu-new-${i}`)

function toFollowUp(f: CaseFollowUpDto, i: number, c: HealthCaseDto): FollowUp {
  return {
    id: followUpId(f, i),
    action: f.text,
    dueAt: dueAtOf(f.dueDate),
    assigneeId: staffRef(c.assigneeId),
    done: f.done,
    doneAt: null,
    createdAt: fromEpoch(c.openedAt) ?? "",
    createdBy: "",
  }
}

/** Evidence items are not described in the collection (always `[]`); read the common media fields if present. */
function toEvidence(items: unknown[], at: string): MediaRef[] {
  return items.flatMap((raw, i): MediaRef[] => {
    if (!raw || typeof raw !== "object") return []
    const e = raw as Record<string, unknown>
    const kind = e.mediaKind ?? e.kind
    return [
      {
        id: `ev-${String(e.id ?? i)}`,
        kind: kind === "video" ? "video" : "photo",
        caption: String(e.mediaKey ?? e.caption ?? e.url ?? `Evidence ${i + 1}`),
        at,
        byUserId: "",
      },
    ]
  })
}

export function toHealthCase(c: HealthCaseDto): HealthCase {
  const openedAt = fromEpoch(c.openedAt) ?? ""
  const events = c.events ?? []
  return {
    id: c.id,
    animalId: String(c.animalId),
    title: c.finding,
    status: caseStatusOf(c.status),
    signCodes: c.system ? [c.system] : [],
    openedAt,
    openedBy: "",
    assigneeId: c.assigneeId ? staffRef(c.assigneeId) : null,
    observationIds: events.filter((e) => e.observationId != null).map((e) => String(e.observationId)),
    inspectionIds: events.filter((e) => e.inspectionId != null).map((e) => String(e.inspectionId)),
    followUps: (c.followUps ?? []).map((f, i) => toFollowUp(f, i, c)),
    notes: [],
    evidence: toEvidence(c.evidence ?? [], openedAt),
    aiSummary: null,
    closedAt: fromEpoch(c.closedAt),
    closedBy: null,
    closeReason: closeReasonOf(c.closeReason),
    closeNote: null,
    reopenedAt: fromEpoch(c.reopenedAt),
    updatedAt: fromEpoch(c.updatedAt) ?? openedAt,
  }
}

function nextActionOf(c: HealthCase, overdue: number): NextAction {
  const open = c.followUps.filter((f) => !f.done).sort((a, b) => a.dueAt.localeCompare(b.dueAt))
  if (overdue > 0 || (open[0] && open[0].dueAt.slice(0, 10) < todayISO()))
    return { label: "Follow-up overdue", tone: "danger", dueAt: open[0]?.dueAt ?? null }
  if (open[0]) return { label: open[0].action, tone: "default", dueAt: open[0].dueAt }
  if (c.status === "needs_review") return { label: "Needs review", tone: "default", dueAt: null }
  return { label: "—", tone: "default", dueAt: null }
}

function toListItem(dto: CaseListItemDto | CaseDetailDto, overdue?: number): CaseListItem {
  const c = toHealthCase(dto.healthCase)
  const animal = toAnimalFromMedication(dto.animal)
  const overdueCount = overdue ?? c.followUps.filter((f) => !f.done && f.dueAt.slice(0, 10) < todayISO()).length
  return {
    case: c,
    animal,
    speciesName: dto.animal.species,
    assigneeName: dto.assignee?.name ?? "",
    observationCount: c.observationIds.length + c.inspectionIds.length,
    nextAction: nextActionOf(c, overdueCount),
    overdueFollowUps: overdueCount,
    live: true,
  }
}

// ---------------------------------------------------------------------------
// List & detail
// ---------------------------------------------------------------------------

export async function listCaseDtos(): Promise<CaseListItemDto[]> {
  return casesApi.list()
}

export async function listCases(params: {
  filter?: CaseFilter
  search?: string
}): Promise<{ items: CaseListItem[]; counts: Record<CaseFilter, number> }> {
  const me = myStaffRef()
  const all = (await casesApi.list()).map((d) => toListItem(d, d.overdueFollowUps))
  const sevenAgo = toISODateTime(new Date(Date.now() - 7 * 86_400_000)).slice(0, 10)
  const predicates: Record<CaseFilter, (i: CaseListItem) => boolean> = {
    all: () => true,
    open: (i) => i.case.status !== "closed",
    needs_review: (i) => i.case.status === "needs_review",
    last_7_days: (i) => i.case.updatedAt.slice(0, 10) >= sevenAgo,
    assigned_to_me: (i) => Boolean(me) && i.case.assigneeId === me && i.case.status !== "closed",
    closed: (i) => i.case.status === "closed",
  }
  const counts = Object.fromEntries(Object.entries(predicates).map(([k, p]) => [k, all.filter(p).length])) as Record<CaseFilter, number>
  const q = (params.search ?? "").trim().toLowerCase()
  const items = all
    .filter(predicates[params.filter ?? "all"])
    .filter(
      (i) =>
        !q ||
        i.case.id.toLowerCase().includes(q) ||
        i.case.title.toLowerCase().includes(q) ||
        i.animal.name.toLowerCase().includes(q) ||
        i.animal.kennelCode.toLowerCase().includes(q)
    )
  return { items, counts }
}

function linkedOf(events: CaseEventDto[]): LinkedEvent[] {
  return events
    .map((e): LinkedEvent => ({
      id: `ev-${e.id}`,
      at: fromEpoch(e.at) ?? "",
      meta: [e.by, e.observationId != null ? "observation" : e.inspectionId != null ? "inspection" : null].filter(Boolean).join(" · "),
      text: e.detail ? `${e.title} — ${e.detail}` : e.title,
      kind: e.kind === "opened" ? "created" : e.inspectionId != null ? "inspection" : "observation",
      aiRouted: false,
      media: [],
    }))
    .sort((a, b) => b.at.localeCompare(a.at))
}

export function toCaseDetail(dto: CaseDetailDto): CaseDetail {
  const item = toListItem(dto)
  const c = item.case
  const summary: AiSummary = {
    bullets: dto.summary ? [{ text: dto.summary, citations: [] }] : [],
    updatedAt: c.updatedAt,
  }
  return {
    ...item,
    summary,
    stay: stayProgress(item.animal.arrivalDate, item.animal.releaseDate),
    linked: linkedOf(dto.healthCase.events ?? []),
    openedByName: dto.healthCase.events?.find((e) => e.kind === "opened")?.by ?? "",
    closedByName: null,
    followUps: c.followUps
      .slice()
      .sort((a, b) => Number(a.done) - Number(b.done) || a.dueAt.localeCompare(b.dueAt))
      .map((f) => ({ ...f, assigneeName: item.assigneeName, overdue: !f.done && f.dueAt.slice(0, 10) < todayISO() })),
    notes: [],
    pendingObservationId: dto.pendingObservationId != null ? String(dto.pendingObservationId) : null,
  }
}

export async function getCase(id: string): Promise<CaseDetail> {
  return toCaseDetail(await casesApi.get(id))
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

/** `assigneeId` in PATCH is the stringified staff id. App user refs look like "staff-5". */
export function staffIdOf(ref: string): string {
  const n = Number(ref.replace(/^staff-/, ""))
  if (!Number.isInteger(n) || n <= 0) throw new ApiError("VALIDATION", "Pick someone to assign.", "assigneeId")
  return String(n)
}

const toFollowUpDto = (f: CaseFollowUpDto): CaseFollowUpDto => ({ id: f.id ?? null, text: f.text, dueDate: f.dueDate, done: f.done })

export async function assignCase(id: string, assigneeRef: string): Promise<void> {
  await casesApi.patch(id, { assigneeId: staffIdOf(assigneeRef) })
}

/** Adds a follow-up: PATCH replaces the whole list, so the current list is read first. */
export async function addFollowUp(id: string, input: FollowUpInput): Promise<void> {
  const text = input.action.trim()
  if (!text) throw new ApiError("VALIDATION", "Enter the follow-up action.", "action")
  if (!input.dueAt) throw new ApiError("VALIDATION", "Pick a due date.", "dueAt")
  const current = await casesApi.get(id)
  if (caseStatusOf(current.healthCase.status) === "closed") throw new ApiError("CONFLICT", "Closed cases can't take new follow-up actions.")
  const followUps = [
    ...(current.healthCase.followUps ?? []).map(toFollowUpDto),
    { id: null, text, dueDate: input.dueAt.slice(0, 10), done: false },
  ]
  const body: { followUps: CaseFollowUpDto[]; assigneeId?: string } = { followUps }
  if (input.assigneeId && staffRef(current.healthCase.assigneeId) !== input.assigneeId) body.assigneeId = staffIdOf(input.assigneeId)
  await casesApi.patch(id, body)
}

export async function setFollowUpDone(caseId: string, followUpRef: string, done: boolean): Promise<void> {
  const current = await casesApi.get(caseId)
  const list = (current.healthCase.followUps ?? []).map(toFollowUpDto)
  const idx = list.findIndex((f, i) => followUpId(f, i) === followUpRef)
  if (idx < 0) throw new ApiError("NOT_FOUND", "Follow-up not found. Reload the case and try again.")
  list[idx] = { ...list[idx], done }
  await casesApi.patch(caseId, { followUps: list })
}

export async function closeCase(caseId: string, reason: CloseReason, note: string): Promise<void> {
  if (!note.trim()) throw new ApiError("VALIDATION", "Add a closing note.", "note")
  await casesApi.close(caseId, { reason, note: note.trim() })
}

/**
 * People who can be assigned. The API has no staff directory, so this lists the
 * assignees it returns on cases, plus the signed-in user.
 */
export async function listCaseAssignees(selfName: string): Promise<{ id: string; name: string; role: string }[]> {
  const out = new Map<string, { id: string; name: string; role: string }>()
  const me = myStaffRef()
  if (me) out.set(me, { id: me, name: `${selfName} (you)`, role: "" })
  try {
    for (const d of await casesApi.list()) {
      const id = staffRef(d.assignee?.id)
      if (d.assignee && id !== me) out.set(id, { id, name: d.assignee.name, role: d.assignee.role })
    }
  } catch {
    // Assigning still works for "you" when the list can't be loaded.
  }
  return [...out.values()]
}

/** Open cases per animal, used by the animal list/detail and release checks. */
export async function casesForAnimal(stayId: number): Promise<CaseListItem[]> {
  return (await casesApi.list())
    .filter((d) => d.animal.id === stayId || d.healthCase.animalId === stayId)
    .map((d) => toListItem(d, d.overdueFollowUps))
}

export async function caseCounts(): Promise<{ open: number; needsReview: number; overdueFollowUps: number; updatedToday: number }> {
  const all = await casesApi.list()
  const open = all.filter((d) => caseStatusOf(d.healthCase.status) !== "closed")
  const today = todayISO()
  return {
    open: open.length,
    needsReview: open.filter((d) => caseStatusOf(d.healthCase.status) === "needs_review").length,
    overdueFollowUps: open.reduce((n, d) => n + (d.overdueFollowUps ?? 0), 0),
    updatedToday: open.filter((d) => (fromEpoch(d.healthCase.updatedAt) ?? "").startsWith(today)).length,
  }
}

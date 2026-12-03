/**
 * Demo stand-in for the case endpoints (API mode with NEXT_PUBLIC_CASES_DATA=demo, the default):
 *   GET   /cases                 list, open/review first then most recently updated
 *   GET   /cases/{caseNumber}    detail
 *   PATCH /cases/{caseNumber}    assignee and/or full follow-up list
 *   POST  /cases/{caseNumber}/close
 *
 * Responses have the collection's DTO shapes, so ../cases.ts maps them unchanged. Cases sit on the
 * live staying animals; edits (assign, follow-ups, close) and cases opened from the demo review
 * queue are kept in memory until the page reloads.
 */
import { now } from "@/lib/clock"
import { ApiError } from "@/lib/errors"
import { getSessionUserId } from "@/stores/session-store"

import type {
  AnimalStayDto,
  CaseAssigneeDto,
  CaseDetailDto,
  CaseEventDto,
  CaseFollowUpDto,
  CaseListItemDto,
  CloseCaseRequest,
  HealthCaseDto,
  PatchCaseRequest,
} from "../../api/types"
import { demoStays, epochHoursAgo, isoDateDaysAgo, nth, toMedicationAnimal } from "./shared"

const JANE: CaseAssigneeDto = { id: 5, name: "Officer Jane", role: "officer" }
const JOHN: CaseAssigneeDto = { id: 10, name: "Officer John", role: "officer" }

/** The signed-in staff member (dev-token sessions look like "api-aqc_staff-1"). */
function me(): CaseAssigneeDto {
  const id = Number(/^api-aqc_staff-(\d+)$/.exec(getSessionUserId() ?? "")?.[1] ?? 1)
  return { id, name: `Officer ${id}`, role: "officer" }
}

interface DemoCase {
  healthCase: HealthCaseDto
  stay: AnimalStayDto
  assignee: CaseAssigneeDto | null
  summary: string | null
}

let store: DemoCase[] | null = null
let seq = { case: 200, followUp: 100, event: 100 }

const fu = (text: string, dueInDays: number, done = false): CaseFollowUpDto => ({
  id: ++seq.followUp,
  text,
  dueDate: isoDateDaysAgo(-dueInDays),
  done,
})

const ev = (hoursAgo: number, kind: string, title: string, by: string, detail: string | null = null): CaseEventDto => ({
  id: ++seq.event,
  at: epochHoursAgo(hoursAgo),
  kind,
  title,
  by,
  detail,
  observationId: null,
  inspectionId: null,
})

function seed(stays: AnimalStayDto[]): DemoCase[] {
  const make = (
    n: number,
    stay: AnimalStayDto,
    c: Pick<HealthCaseDto, "finding" | "system" | "status"> & { openedHoursAgo: number; updatedHoursAgo: number },
    assignee: CaseAssigneeDto | null,
    followUps: CaseFollowUpDto[],
    events: CaseEventDto[],
    summary: string | null,
    closed?: { hoursAgo: number; reason: string }
  ): DemoCase => ({
    stay,
    assignee,
    summary,
    healthCase: {
      id: `C-DEMO-${String(n).padStart(4, "0")}`,
      animalId: stay.id,
      finding: c.finding,
      system: c.system,
      status: c.status,
      openedAt: epochHoursAgo(c.openedHoursAgo),
      updatedAt: epochHoursAgo(c.updatedHoursAgo),
      assigneeId: assignee?.id ?? null,
      followUps,
      events,
      evidence: [],
      closedAt: closed ? epochHoursAgo(closed.hoursAgo) : null,
      closeReason: closed?.reason ?? null,
      reopenedAt: null,
    },
  })
  const you = me()
  return [
    make(
      101,
      nth(stays, 0),
      { finding: "Soft stool, reduced appetite", system: "GI", status: "open", openedHoursAgo: 50, updatedHoursAgo: 3 },
      you,
      [fu("Recheck stool at PM inspection", -1), fu("Weigh before AM feed", 0), fu("Start probiotic with food", -2, true)],
      [
        ev(50, "opened", "Case opened", JOHN.name, "Soft stool for 2 days; appetite at half. Mentation normal."),
        ev(26, "observation", "Observation added", "Contractor Mei", "Stool still soft, ate about half."),
        ev(3, "follow-up", "Follow-up added", you.name, "Weigh before AM feed"),
      ],
      "Open GI case: soft stool and reduced appetite for 2 days, mentation normal. Probiotic started; stool recheck overdue."
    ),
    make(
      102,
      nth(stays, 1),
      { finding: "Mild conjunctivitis, left eye", system: "Eyes", status: "open", openedHoursAgo: 30, updatedHoursAgo: 8 },
      JANE,
      [fu("Clean eye and recheck discharge", 1)],
      [
        ev(30, "opened", "Case opened", JANE.name, "Clear discharge from left eye, mild redness."),
        ev(8, "inspection", "AM inspection", "Contractor Mei", "Discharge reduced."),
      ],
      "Mild left-eye conjunctivitis, improving since yesterday."
    ),
    make(
      103,
      nth(stays, 2),
      { finding: "Intermittent dry cough", system: "Respiratory", status: "review", openedHoursAgo: 6, updatedHoursAgo: 1 },
      null,
      [],
      [
        ev(6, "opened", "Case opened", JOHN.name, "Coughed 3 times during walk."),
        ev(1, "observation", "Observation added", "Contractor Mei"),
      ],
      "New respiratory case waiting for review; no assignee yet."
    ),
    make(
      104,
      nth(stays, 3),
      { finding: "Limping, right forelimb", system: "Musculoskeletal", status: "open", openedHoursAgo: 75, updatedHoursAgo: 20 },
      JOHN,
      [fu("Restrict exercise, recheck gait", -2), fu("Vet review if no improvement", 2)],
      [ev(75, "opened", "Case opened", JOHN.name, "Toe-touching lame after play.")],
      "Right-forelimb lameness for 3 days; gait recheck overdue."
    ),
    make(
      105,
      nth(stays, 0),
      { finding: "Hot spot on left flank", system: "Skin", status: "closed", openedHoursAgo: 190, updatedHoursAgo: 70 },
      JANE,
      [fu("Apply topical spray twice daily", -5, true)],
      [ev(190, "opened", "Case opened", JANE.name), ev(70, "closed", "Case closed", JANE.name, "Resolved — skin healed.")],
      "Closed skin case: hot spot healed after topical treatment.",
      { hoursAgo: 70, reason: "resolved" }
    ),
  ]
}

async function cases(): Promise<DemoCase[]> {
  if (!store) {
    const stays = await demoStays()
    store ??= seed(stays)
  }
  return store
}

const isOpen = (c: DemoCase) => c.healthCase.status !== "closed"
const overdue = (c: DemoCase) => c.healthCase.followUps.filter((f) => !f.done && f.dueDate < isoDateDaysAgo(0)).length

function detail(c: DemoCase): CaseDetailDto {
  return {
    healthCase: structuredClone(c.healthCase),
    animal: toMedicationAnimal(c.stay),
    assignee: c.assignee,
    summary: c.summary,
    pendingObservationId: null,
  }
}

async function find(id: string | number): Promise<DemoCase> {
  const c = (await cases()).find((x) => x.healthCase.id === String(id))
  if (!c) throw new ApiError("NOT_FOUND", "Case not found.", undefined, 404)
  return c
}

const KNOWN: CaseAssigneeDto[] = [JANE, JOHN]

export const demoCasesApi = {
  async list(): Promise<CaseListItemDto[]> {
    return (await cases())
      .slice()
      .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.healthCase.updatedAt - a.healthCase.updatedAt)
      .map((c) => ({
        healthCase: structuredClone(c.healthCase),
        animal: toMedicationAnimal(c.stay),
        assignee: c.assignee,
        overdueFollowUps: overdue(c),
      }))
  },

  async get(id: string | number): Promise<CaseDetailDto> {
    return detail(await find(id))
  },

  async patch(id: string | number, body: PatchCaseRequest): Promise<CaseDetailDto> {
    const c = await find(id)
    if (body.assigneeId !== undefined) {
      const staffId = body.assigneeId == null ? null : Number(body.assigneeId)
      c.assignee =
        staffId == null
          ? null
          : ([...KNOWN, me()].find((a) => a.id === staffId) ?? { id: staffId, name: `Officer ${staffId}`, role: "officer" })
      c.healthCase.assigneeId = staffId
      c.healthCase.events.push(ev(0, "assigned", staffId == null ? "Unassigned" : `Assigned to ${c.assignee!.name}`, me().name))
    }
    if (body.followUps) {
      c.healthCase.followUps = body.followUps.map((f) => ({ ...f, id: f.id ?? ++seq.followUp }))
    }
    c.healthCase.updatedAt = now().getTime()
    return detail(c)
  },

  async close(id: string | number, body: CloseCaseRequest): Promise<CaseDetailDto> {
    const c = await find(id)
    if (c.healthCase.status === "closed") throw new ApiError("CONFLICT", "Case is already closed.", undefined, 409)
    c.healthCase.status = "closed"
    c.healthCase.closedAt = now().getTime()
    c.healthCase.closeReason = body.reason
    c.healthCase.updatedAt = now().getTime()
    c.healthCase.events.push(ev(0, "closed", "Case closed", me().name, body.note || null))
    return detail(c)
  },
}

/**
 * The demo review queue routed an observation: open a new demo case, or add it to / reopen an
 * existing one. Returns the case number.
 */
export async function routeIntoDemoCase(input: {
  action: "new-case" | "update-case" | "reopen-case"
  stayId: number
  caseId: string | number | null
  finding: string | null
  clinicalSystem: string | null
  text: string
}): Promise<string> {
  const all = await cases()
  const by = me().name
  if (input.action === "new-case") {
    const stay = (await demoStays()).find((s) => s.id === input.stayId) ?? nth(await demoStays(), 0)
    const id = `C-DEMO-${String(++seq.case).padStart(4, "0")}`
    all.push({
      stay,
      assignee: null,
      summary: null,
      healthCase: {
        id,
        animalId: stay.id,
        finding: input.finding ?? "",
        system: input.clinicalSystem ?? "General",
        status: "open",
        openedAt: now().getTime(),
        updatedAt: now().getTime(),
        assigneeId: null,
        followUps: [],
        events: [ev(0, "opened", "Case opened", by, input.text)],
        evidence: [],
        closedAt: null,
        closeReason: null,
        reopenedAt: null,
      },
    })
    return id
  }
  const c = await find(input.caseId ?? "")
  if (input.action === "reopen-case") {
    c.healthCase.status = "open"
    c.healthCase.reopenedAt = now().getTime()
    c.healthCase.closedAt = null
    c.healthCase.closeReason = null
    c.healthCase.events.push(ev(0, "reopened", "Case reopened", by, input.text))
  } else {
    c.healthCase.events.push(ev(0, "observation", "Observation added", by, input.text))
  }
  c.healthCase.updatedAt = now().getTime()
  return c.healthCase.id
}

/** Forget demo edits (tests). */
export function resetCasesDemo(): void {
  store = null
  seq = { case: 200, followUp: 100, event: 100 }
}

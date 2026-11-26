import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios"
import { afterEach, describe, expect, it } from "vitest"

import { http } from "../api/axios-instance"
import { clearTokens, setTokens } from "../api/token-store"
import type { CaseDetailDto, CaseListItemDto, HealthCaseDto, MedicationAnimalDto, ReviewQueueItemDto } from "../api/types"
import { addFollowUp, assignCase, caseStatusOf, closeCase, listCases, setFollowUpDone, toCaseDetail, toHealthCase } from "./cases"
import { getTriageInfo, listReviewQueue, routeObservation, routingActionOf } from "./triage"

const animal: MedicationAnimalDto = {
  id: 1,
  name: "Buddy",
  kennel: "KC1-2",
  species: "Dog",
  sex: "Male",
  countryCode: "AU",
  microchip: "900082000123456",
  dateOfBirth: "2020-05-15",
  arrivalDate: "2026-11-14",
  releaseDate: null,
  status: "active-monitoring",
  today: { arrivalExam: "done", amInspection: "done", pmInspection: "due" },
}

const hc = (over: Partial<HealthCaseDto> = {}): HealthCaseDto => ({
  id: "C-2026-0142",
  animalId: 1,
  finding: "Soft stool, reduced appetite",
  system: "GI",
  status: "open",
  openedAt: Date.UTC(2026, 10, 24, 1),
  updatedAt: Date.UTC(2026, 10, 25, 1),
  assigneeId: 5,
  followUps: [
    { id: 1, text: "Recheck stool", dueDate: "2026-11-26", done: false },
    { id: 2, text: "Start probiotic", dueDate: "2026-11-25", done: true },
  ],
  events: [
    {
      id: 1,
      at: Date.UTC(2026, 10, 24, 1),
      kind: "opened",
      title: "Case opened",
      by: "Officer John",
      detail: "Soft stool",
      observationId: 50,
      inspectionId: null,
    },
  ],
  evidence: [],
  closedAt: null,
  closeReason: null,
  reopenedAt: null,
  ...over,
})

const detail = (over: Partial<HealthCaseDto> = {}): CaseDetailDto => ({
  healthCase: hc(over),
  animal,
  assignee: { id: 5, name: "Officer Jane", role: "officer" },
  summary: "Open GI case.",
  pendingObservationId: null,
})

type Call = { method: string; url: string; body: unknown }

/** Stubs the API: `routes["GET /cases"] = data`; records every request. */
function stub(routes: Record<string, unknown>): Call[] {
  const calls: Call[] = []
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const method = (config.method ?? "get").toUpperCase()
    const url = config.url ?? ""
    calls.push({ method, url, body: config.data ? JSON.parse(config.data as string) : undefined })
    const key = `${method} ${url}`
    if (!(key in routes)) throw new Error(`Unexpected request ${key}`)
    return { data: routes[key], status: 200, statusText: "", headers: {}, config }
  }
  http.defaults.adapter = adapter
  setTokens({ access_token: "t", refresh_token: "r", token_type: "Bearer", expires_in: 3600 })
  return calls
}

afterEach(() => {
  clearTokens()
  http.defaults.adapter = undefined
})

describe("case mapping", () => {
  it("maps API statuses", () => {
    expect(caseStatusOf("open")).toBe("open")
    expect(caseStatusOf("review")).toBe("needs_review")
    expect(caseStatusOf("closed")).toBe("closed")
  })

  it("maps a health case onto the domain model", () => {
    const c = toHealthCase(hc())
    expect(c).toMatchObject({
      id: "C-2026-0142",
      animalId: "1",
      title: "Soft stool, reduced appetite",
      status: "open",
      assigneeId: "staff-5",
    })
    expect(c.followUps.map((f) => [f.id, f.dueAt, f.done])).toEqual([
      ["fu-1", "2026-11-26T23:59:00", false],
      ["fu-2", "2026-11-25T23:59:00", true],
    ])
    expect(c.observationIds).toEqual(["50"])
  })

  it("builds the detail with the summary text and linked events", () => {
    const d = toCaseDetail(detail())
    expect(d.summary.bullets[0].text).toBe("Open GI case.")
    expect(d.assigneeName).toBe("Officer Jane")
    expect(d.linked[0]).toMatchObject({ kind: "created", meta: "Officer John · observation" })
    expect(d.live).toBe(true)
  })

  it("lists cases and counts tabs", async () => {
    const rows: CaseListItemDto[] = [
      { healthCase: hc(), animal, assignee: null, overdueFollowUps: 1 },
      { healthCase: hc({ id: "C-2026-0001", status: "closed" }), animal, assignee: null, overdueFollowUps: 0 },
    ]
    stub({ "GET /cases": rows })
    const res = await listCases({ filter: "open" })
    expect(res.items.map((i) => i.case.id)).toEqual(["C-2026-0142"])
    expect(res.counts).toMatchObject({ open: 1, closed: 1 })
    expect(res.items[0].nextAction).toMatchObject({ label: "Follow-up overdue", tone: "danger" })
  })
})

describe("case mutations", () => {
  it("assigns with a stringified staff id", async () => {
    const calls = stub({ "PATCH /cases/C-2026-0142": detail() })
    await assignCase("C-2026-0142", "staff-10")
    expect(calls[0]).toEqual({ method: "PATCH", url: "/cases/C-2026-0142", body: { assigneeId: "10" } })
  })

  it("adds a follow-up by sending the full list", async () => {
    const calls = stub({ "GET /cases/C-2026-0142": detail(), "PATCH /cases/C-2026-0142": detail() })
    await addFollowUp("C-2026-0142", { action: "Weigh", dueAt: "2026-11-27T08:00:00", assigneeId: "staff-5" })
    expect(calls[1].body).toEqual({
      followUps: [
        { id: 1, text: "Recheck stool", dueDate: "2026-11-26", done: false },
        { id: 2, text: "Start probiotic", dueDate: "2026-11-25", done: true },
        { id: null, text: "Weigh", dueDate: "2026-11-27", done: false },
      ],
    })
  })

  it("ticks one follow-up and keeps the rest", async () => {
    const calls = stub({ "GET /cases/C-2026-0142": detail(), "PATCH /cases/C-2026-0142": detail() })
    await setFollowUpDone("C-2026-0142", "fu-1", true)
    expect((calls[1].body as { followUps: { done: boolean }[] }).followUps.map((f) => f.done)).toEqual([true, true])
  })

  it("closes with reason and note", async () => {
    const calls = stub({ "POST /cases/C-2026-0142/close": detail({ status: "closed" }) })
    await closeCase("C-2026-0142", "resolved", " Recovered ")
    expect(calls[0].body).toEqual({ reason: "resolved", note: "Recovered" })
  })
})

describe("triage", () => {
  const queueRow: ReviewQueueItemDto = {
    id: 50,
    text: "Animal appears lethargic.",
    submittedAt: "2026-11-12T09:00:00Z",
    status: "review",
    aiUnavailable: false,
    submittedBy: { id: 10, name: "Officer John" },
    animal: { stayId: 1, name: "Buddy", species: "Dog", kennelCode: "A-01" },
    aiSuggestion: { suggestedAction: "new-case", severity: "moderate", signs: ["lethargy", "anorexia"] },
  }

  it("maps routing actions", () => {
    expect(routingActionOf("timeline-only")).toBe("timeline")
    expect(routingActionOf("reopen-case")).toBe("reopen_case")
  })

  it("lists the review queue", async () => {
    stub({ "GET /observations/review-queue": [queueRow] })
    const { items } = await listReviewQueue("oldest")
    expect(items[0]).toMatchObject({ reporterName: "Officer John", severity: "moderate", live: true })
    expect(items[0].observation.ai?.suggestedAction).toBe("new_case")
    expect(items[0].candidates[0].animal).toMatchObject({ id: "1", kennelCode: "A-01" })
  })

  it("reads the AI result for confidence, signs and suggestion", async () => {
    stub({
      "GET /observations/review-queue": [queueRow],
      "GET /observations/50/ai-result": {
        observationId: 50,
        matchedStayId: 1,
        matchConfidence: 0.95,
        foodExtracted: "not eating",
        stoolExtracted: null,
        onsetDate: "2026-11-11",
        severity: "moderate",
        suggestedAction: "update-case",
        suggestedCaseId: "C-2026-0142",
        rationale: "Consistent with GI issue.",
        signs: [{ code: "lethargy" }],
      },
    })
    const { items } = await listReviewQueue("oldest")
    const info = await getTriageInfo(items[0])
    expect(info).toMatchObject({
      suggestedAction: "update_case",
      suggestedCaseId: "C-2026-0142",
      signs: ["lethargy"],
      extracted: ["Food: not eating"],
    })
    expect(info.candidates[0].confidence).toBe(0.95)
  })

  it("confirms a new case with finding and clinical system", async () => {
    const calls = stub({ "POST /observations/50/route": { observation: {}, action: "new-case", caseId: 42, caseNumber: "C-2026-0142" } })
    const res = await routeObservation("50", {
      animalId: "1",
      action: "new_case",
      caseId: null,
      finding: " Lethargy ",
      clinicalSystem: "GI",
      signs: ["lethargy"],
    })
    expect(res.caseId).toBe("C-2026-0142")
    expect(calls[0].body).toEqual({
      action: "new-case",
      stayId: 1,
      caseId: null,
      finding: "Lethargy",
      clinicalSystem: "GI",
      confirmedSigns: ["lethargy"],
    })
  })

  it("requires a case for update and reopen", async () => {
    await expect(routeObservation("50", { animalId: "1", action: "update_case", caseId: null })).rejects.toMatchObject({ field: "caseId" })
  })
})

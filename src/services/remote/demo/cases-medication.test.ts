import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios"
import { afterEach, describe, expect, it } from "vitest"

import { todayISO } from "@/lib/clock"
import { isApiError } from "@/lib/errors"

import { http } from "../../api/axios-instance"
import { clearTokens, setTokens } from "../../api/token-store"
import type { AnimalStayDto } from "../../api/types"
import { toCaseDetail } from "../cases"
import { demoCasesApi, resetCasesDemo, routeIntoDemoCase } from "./cases"
import { demoMedicationApi, resetMedicationDemo } from "./medication"
import { resetDemoStays } from "./shared"

const stay = (id: number, name: string): AnimalStayDto => ({
  id,
  name,
  kennelId: id,
  kennelCode: `K-0${id}`,
  kennelBlock: "K",
  species: "Dog",
  sex: "Male",
  countryCode: "AU",
  countryName: "Australia",
  microchip: "",
  dateOfBirth: null,
  arrivalDate: "2026-11-20",
  releaseDate: "2026-12-20",
  status: "staying",
  createdBy: 1,
  createdAt: "2026-11-20T00:00:00Z",
  updatedAt: "2026-11-20T00:00:00Z",
})

/** Only `GET /animals` may reach the network. */
function stubAnimals(rows: AnimalStayDto[]): string[] {
  const calls: string[] = []
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const key = `${(config.method ?? "get").toUpperCase()} ${config.url}`
    calls.push(key)
    if (key !== "GET /animals") throw new Error(`Unexpected request ${key}`)
    return { data: rows, status: 200, statusText: "", headers: {}, config }
  }
  http.defaults.adapter = adapter
  setTokens({ access_token: "t", refresh_token: "r", token_type: "Bearer", expires_in: 3600 })
  return calls
}

afterEach(() => {
  resetCasesDemo()
  resetMedicationDemo()
  resetDemoStays()
  clearTokens()
  http.defaults.adapter = undefined
})

describe("demo cases", () => {
  it("lists cases on the live animals, open first, and maps them with the real mapper", async () => {
    const calls = stubAnimals([stay(7, "Rex"), stay(9, "Kiki")])
    const rows = await demoCasesApi.list()
    expect(calls).toEqual(["GET /animals"])
    expect(rows.length).toBeGreaterThanOrEqual(4)
    expect(rows.every((r) => [7, 9].includes(r.animal.id))).toBe(true)
    const firstClosed = rows.findIndex((r) => r.healthCase.status === "closed")
    expect(rows.slice(firstClosed).every((r) => r.healthCase.status === "closed")).toBe(true)
    expect(rows.some((r) => r.overdueFollowUps > 0)).toBe(true)

    const detail = toCaseDetail(await demoCasesApi.get(rows[0].healthCase.id))
    expect(detail.case.id).toBe(rows[0].healthCase.id)
    expect(detail.animal.name).toMatch(/Rex|Kiki/)
  })

  it("patches assignee and follow-ups, closes, and answers 404/409 like the API", async () => {
    stubAnimals([stay(7, "Rex")])
    const [first] = await demoCasesApi.list()
    const id = first.healthCase.id

    const assigned = await demoCasesApi.patch(id, { assigneeId: "5" })
    expect(assigned.assignee).toMatchObject({ id: 5, name: "Officer Jane" })

    const list = [...first.healthCase.followUps, { id: null, text: "Weigh PM", dueDate: todayISO(), done: false }]
    const patched = await demoCasesApi.patch(id, { followUps: list })
    expect(patched.healthCase.followUps.at(-1)).toMatchObject({ text: "Weigh PM", id: expect.any(Number) })

    const closed = await demoCasesApi.close(id, { reason: "resolved", note: "Better" })
    expect(closed.healthCase).toMatchObject({ status: "closed", closeReason: "resolved" })
    await expect(demoCasesApi.close(id, { reason: "resolved", note: "" })).rejects.toSatisfy((e) => isApiError(e) && e.status === 409)
    await expect(demoCasesApi.get("C-NOPE")).rejects.toSatisfy((e) => isApiError(e) && e.status === 404)
  })

  it("opens and reopens cases routed from the demo review queue", async () => {
    stubAnimals([stay(7, "Rex")])
    const id = await routeIntoDemoCase({
      action: "new-case",
      stayId: 7,
      caseId: null,
      finding: "Lethargic",
      clinicalSystem: "GI",
      text: "Slow to get up",
    })
    expect((await demoCasesApi.get(id)).healthCase).toMatchObject({ finding: "Lethargic", status: "open", animalId: 7 })

    const closedCase = (await demoCasesApi.list()).find((r) => r.healthCase.status === "closed")!
    await routeIntoDemoCase({
      action: "reopen-case",
      stayId: 7,
      caseId: closedCase.healthCase.id,
      finding: null,
      clinicalSystem: null,
      text: "Again",
    })
    expect((await demoCasesApi.get(closedCase.healthCase.id)).healthCase.status).toBe("open")
  })
})

describe("demo medication", () => {
  it("computes slot statuses from the app clock (08:42 in tests) and lists overdue animals first", async () => {
    stubAnimals([stay(7, "Rex"), stay(8, "Bo"), stay(9, "Kiki"), stay(10, "Pip")])
    const today = todayISO()
    const animals = await demoMedicationApi.animals(today)
    expect(animals.length).toBeGreaterThan(0)
    expect(animals.map((a) => a.overdueCount)).toEqual([...animals.map((a) => a.overdueCount)].sort((a, b) => b - a))

    const day = await demoMedicationApi.day(7, today)
    const bySlot = Object.fromEntries(day.slots.map((s) => [`${s.item} ${s.time}`, s.status]))
    expect(bySlot).toMatchObject({
      "Amoxicillin 08:00": "administered",
      "Probiotic paste 12:00": "upcoming",
      "Amoxicillin 18:00": "upcoming",
    })
    expect(day.slots.find((s) => s.time === "08:00")?.administration).toMatchObject({ by: "Officer John" })
  })

  it("records a dose once and rejects unknown or duplicate slots", async () => {
    stubAnimals([stay(7, "Rex")])
    const slot = `${todayISO()}T12:00`
    const dto = await demoMedicationApi.recordAdministration({ scheduleId: 802, slot, remarks: null })
    expect(dto).toMatchObject({ scheduleId: 802, animalId: 7, slot })
    expect((await demoMedicationApi.day(7, todayISO())).slots.find((s) => s.slot === slot)?.status).toBe("administered")
    await expect(demoMedicationApi.recordAdministration({ scheduleId: 802, slot, remarks: null })).rejects.toSatisfy(
      (e) => isApiError(e) && e.status === 409
    )
    await expect(demoMedicationApi.recordAdministration({ scheduleId: 1, slot, remarks: null })).rejects.toSatisfy(
      (e) => isApiError(e) && e.status === 404
    )
  })
})

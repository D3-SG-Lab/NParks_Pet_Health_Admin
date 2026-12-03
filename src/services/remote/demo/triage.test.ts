import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios"
import { afterEach, describe, expect, it } from "vitest"

import { isApiError } from "@/lib/errors"

import { http } from "../../api/axios-instance"
import { clearTokens, setTokens } from "../../api/token-store"
import type { AnimalStayDto } from "../../api/types"
import { demoTriageApi, resetTriageDemo } from "./triage"

const stay = (id: number, name: string, status: AnimalStayDto["status"] = "staying"): AnimalStayDto => ({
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
  status,
  createdBy: 1,
  createdAt: "2026-11-20T00:00:00Z",
  updatedAt: "2026-11-20T00:00:00Z",
})

/** Only `GET /animals` may reach the network; any AI routing call fails the test. */
function stubAnimals(rows: AnimalStayDto[] | Error): string[] {
  const calls: string[] = []
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const key = `${(config.method ?? "get").toUpperCase()} ${config.url}`
    calls.push(key)
    if (key !== "GET /animals") throw new Error(`Unexpected request ${key}`)
    if (rows instanceof Error) throw rows
    return { data: rows, status: 200, statusText: "", headers: {}, config }
  }
  http.defaults.adapter = adapter
  setTokens({ access_token: "t", refresh_token: "r", token_type: "Bearer", expires_in: 3600 })
  return calls
}

afterEach(() => {
  resetTriageDemo()
  clearTokens()
  http.defaults.adapter = undefined
})

describe("demo AI routing", () => {
  it("builds the review queue on live staying animals, oldest first, in the collection shape", async () => {
    const calls = stubAnimals([stay(7, "Rex"), stay(8, "Old", "released"), stay(9, "Kiki", "active-monitoring")])
    const rows = await demoTriageApi.reviewQueue()
    expect(calls).toEqual(["GET /animals"])
    expect(rows.length).toBeGreaterThan(3)
    const times = rows.map((r) => new Date(r.submittedAt).getTime())
    expect([...times].sort((a, b) => a - b)).toEqual(times)
    for (const r of rows) {
      expect(r.submittedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
      if (r.animal) expect([7, 9]).toContain(r.animal.stayId)
      expect(r.aiSuggestion === null).toBe(r.aiUnavailable)
    }
    expect(rows.some((r) => r.animal === null)).toBe(true)
  })

  it("falls back to the collection's example animals when the list can't be read", async () => {
    stubAnimals(new Error("down"))
    const rows = await demoTriageApi.reviewQueue()
    expect(rows.find((r) => r.animal)?.animal).toMatchObject({ stayId: expect.any(Number), name: expect.any(String) })
  })

  it("returns an AI result for matched items and 404 when the AI produced nothing", async () => {
    stubAnimals([stay(7, "Rex")])
    const rows = await demoTriageApi.reviewQueue()
    const matched = rows.find((r) => r.animal && !r.aiUnavailable)!
    const ai = await demoTriageApi.aiResult(matched.id)
    expect(ai).toMatchObject({ observationId: matched.id, matchedStayId: 7, suggestedCaseId: null })
    expect(ai.signs.map((s) => s.code)).toEqual(matched.aiSuggestion!.signs)

    const none = rows.find((r) => r.aiUnavailable)!
    await expect(demoTriageApi.aiResult(none.id)).rejects.toSatisfy((e) => isApiError(e) && e.status === 404)
  })

  it("routes in memory: validates, removes the item, then answers 409", async () => {
    stubAnimals([stay(7, "Rex")])
    const [first] = await demoTriageApi.reviewQueue()
    const base = { stayId: 7, caseId: null, clinicalSystem: null, confirmedSigns: [] }

    await expect(demoTriageApi.route(first.id, { ...base, action: "new-case", finding: null })).rejects.toSatisfy(
      (e) => isApiError(e) && e.status === 400
    )
    const res = await demoTriageApi.route(first.id, { ...base, action: "new-case", finding: "Lethargic", clinicalSystem: "GI" })
    expect(res).toMatchObject({ action: "new-case", caseNumber: expect.stringMatching(/^C-DEMO-\d{4}$/) })
    expect(res.observation).toMatchObject({ id: first.id, stayId: 7, status: "routed" })

    expect((await demoTriageApi.reviewQueue()).map((r) => r.id)).not.toContain(first.id)
    await expect(demoTriageApi.route(first.id, { ...base, action: "timeline-only", finding: null })).rejects.toSatisfy(
      (e) => isApiError(e) && e.status === 409
    )
  })
})

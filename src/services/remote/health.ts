/**
 * Animals in quarantine with their inspections and observations, loaded once
 * and shared by the operations dashboard and the inspection-status rows:
 *   GET /animals?status=active-monitoring
 *   GET /animals/{id}/inspections        (all dates)
 *   GET /animals/{id}/observations
 *
 * Cases and the review queue come from their own endpoints (./cases.ts, ./triage.ts).
 */
import type { Animal, Inspection, Observation } from "@/types/domain"

import { animalsApi, inspectionsApi, observationsApi } from "../api/api-client"
import type { AnimalStayDto } from "../api/types"
import { STAYING_STATUS, toAnimal, toInspection } from "./mappers"
import { toObservation } from "./observations"

export interface AnimalHealth {
  stay: AnimalStayDto
  animal: Animal
  /** All inspections, newest first; null when they couldn't be loaded. */
  inspections: Inspection[] | null
  /** All observations, newest first; null when they couldn't be loaded. */
  observations: Observation[] | null
}

export interface LiveHealth {
  animals: AnimalHealth[]
  notices: string[]
}

const CACHE_MS = 5_000
let cache: { at: number; promise: Promise<LiveHealth> } | null = null

/**
 * Loads every active-monitoring animal with its inspections and observations.
 * Shared by the dashboard, cases, review queue and nav badges, so the result is
 * reused for a few seconds instead of refetching for each screen part.
 */
export function loadLiveHealth(): Promise<LiveHealth> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.promise
  const promise = fetchLiveHealth()
  cache = { at: Date.now(), promise }
  promise.catch(() => {
    if (cache?.promise === promise) cache = null
  })
  return promise
}

/** Drops the cached load (after recording an inspection or observation). */
export function invalidateLiveHealth() {
  cache = null
}

async function fetchLiveHealth(): Promise<LiveHealth> {
  const stays = await animalsApi.list({ status: STAYING_STATUS })
  const [insps, obs] = await Promise.all([
    Promise.allSettled(stays.map((s) => inspectionsApi.list(s.id))),
    Promise.allSettled(stays.map((s) => observationsApi.listForStay(s.id))),
  ])
  let inspFailed = 0
  let obsFailed = 0
  const animals = stays.map((stay, i): AnimalHealth => {
    const ir = insps[i]
    const or = obs[i]
    if (ir.status !== "fulfilled") inspFailed++
    if (or.status !== "fulfilled") obsFailed++
    return {
      stay,
      animal: toAnimal(stay),
      inspections:
        ir.status === "fulfilled" ? ir.value.map((d) => toInspection(d, stay.kennelCode)).sort((a, b) => b.at.localeCompare(a.at)) : null,
      observations:
        or.status === "fulfilled"
          ? or.value
              .map((d) => ({ ...toObservation(d), aiStatus: d.status === "ready" ? ("needs_review" as const) : ("processing" as const) }))
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          : null,
    }
  })
  const plural = (n: number) => `${n} animal${n === 1 ? "" : "s"}`
  const notices = [
    inspFailed ? `Inspections couldn’t be loaded for ${plural(inspFailed)}; they are left out.` : "",
    obsFailed ? `Observations couldn’t be loaded for ${plural(obsFailed)}; they are left out.` : "",
  ].filter(Boolean)
  return { animals, notices }
}

// ---------------------------------------------------------------------------

/** "Hydration, cardio-respiratory abnormal · food little, stool soft" */
export function findingsText(insp: Inspection): string {
  const abn = insp.results.filter((r) => r.abnormal)
  if (abn.length === 0) return "all normal"
  const systems = abn.filter((r) => r.value === "Abnormal").map((r) => r.label.toLowerCase())
  const intake = abn.filter((r) => r.value !== "Abnormal").map((r) => `${r.label.toLowerCase()} ${r.value.toLowerCase()}`)
  return [systems.length ? `${systems.join(", ")} abnormal` : "", intake.join(", ")].filter(Boolean).join(" · ")
}

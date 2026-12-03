/**
 * Observation triage on the real API:
 *   GET  /observations/review-queue          observations awaiting human triage (oldest first)
 *   GET  /observations/{id}/ai-result        AI match, signs and suggested routing (404 = none)
 *   POST /observations/{id}/route            confirm the routing decision
 *   GET  /me/recent-animals                  last 3 animals the user opened
 */
import { fromUtc, nowISO } from "@/lib/clock"
import { ApiError, isApiError } from "@/lib/errors"
import type { AiReviewReason, Animal, Observation, RoutingAction } from "@/types/domain"

import { animalsApi, observationsApi, timelineApi } from "../api/api-client"
import { aiRoutingDemo } from "../api/config"
import type { ApiRoutingAction, ClinicalSystem, ObservationAiResultDto, ReviewQueueItemDto } from "../api/types"
import type { QueueCandidate, QueueCaseOption, QueueItem, QueueSort, TriageInfo } from "../observations"
import { caseStatusOf, fromEpoch, listCaseDtos } from "./cases"
import { numericId, speciesIdOf, staffRef, toAnimal } from "./mappers"
import { demoTriageApi } from "./demo/triage"

/** The AI routing endpoints, or their local demo stand-in while the backend isn't ready. */
const aiApi = () => (aiRoutingDemo() ? demoTriageApi : observationsApi)

const TO_API: Record<RoutingAction, ApiRoutingAction> = {
  timeline: "timeline-only",
  new_case: "new-case",
  update_case: "update-case",
  reopen_case: "reopen-case",
}

export const routingActionOf = (a: string | null | undefined): RoutingAction | null =>
  a === "timeline-only"
    ? "timeline"
    : a === "new-case"
      ? "new_case"
      : a === "update-case"
        ? "update_case"
        : a === "reopen-case"
          ? "reopen_case"
          : null

export const CLINICAL_SYSTEMS: ClinicalSystem[] = ["GI", "Respiratory", "Skin", "Eyes", "Ears", "General", "Musculoskeletal"]

/** The queue and recent-animal records only carry id, name, species and kennel. */
export function briefAnimal(a: { stayId: number; name: string; species: string; kennelCode: string }): Animal {
  return {
    id: String(a.stayId),
    name: a.name,
    speciesId: speciesIdOf(a.species),
    breed: "",
    sex: "U",
    dateOfBirth: "",
    origin: "",
    microchip: "",
    kennelCode: a.kennelCode,
    arrivalDate: "",
    releaseDate: "",
    stayStatus: "active",
    releasedAt: null,
    releaseNote: null,
    monitoringFlag: false,
    monitoringNote: null,
    monitoringAssigneeId: null,
    monitoringAction: null,
    monitoringDueAt: null,
    createdAt: "",
    createdBy: "",
  }
}

function reviewReason(d: ReviewQueueItemDto): AiReviewReason {
  if (d.aiUnavailable) return "unavailable"
  return d.animal ? "low_confidence" : "no_match"
}

function toQueueObservation(d: ReviewQueueItemDto): Observation {
  const at = fromUtc(d.submittedAt) ?? d.submittedAt
  const stay = d.animal ? String(d.animal.stayId) : null
  return {
    id: String(d.id),
    text: d.text,
    reportedAnimalId: stay,
    animalId: stay,
    createdAt: at,
    createdBy: staffRef(d.submittedBy?.id),
    source: "mobile",
    media: [],
    aiStatus: d.status === "awaiting-confirmation" ? "awaiting_confirmation" : "needs_review",
    ai: d.aiSuggestion
      ? {
          promptVersion: "",
          model: "",
          latencySec: 0,
          candidates: stay ? [{ animalId: stay, confidence: 0 }] : [],
          matchedAnimalId: stay,
          confidence: 0,
          signs: (d.aiSuggestion.signs ?? []).map((code) => ({ code, label: code })),
          onset: null,
          suggestedAction: routingActionOf(d.aiSuggestion.suggestedAction),
          suggestedCaseId: null,
          rationale: "",
          reviewReason: reviewReason(d),
          createdAt: at,
        }
      : null,
    routedAction: null,
    caseId: null,
    triagedBy: null,
    triagedAt: null,
    triageNote: null,
    skippedCount: 0,
  }
}

export async function listReviewQueue(sort: QueueSort): Promise<{ items: QueueItem[]; triagedToday: number }> {
  const rows = await aiApi().reviewQueue()
  const nowMs = new Date(nowISO()).getTime()
  const items = rows.map((d): QueueItem => {
    const observation = toQueueObservation(d)
    const animal = d.animal ? briefAnimal(d.animal) : null
    return {
      observation,
      reporterName: d.submittedBy?.name ?? "",
      reporterRole: "",
      reporterScope: "",
      waitingMinutes: Math.max(0, Math.round((nowMs - new Date(observation.createdAt).getTime()) / 60000)),
      candidates: animal ? [{ animal, speciesName: d.animal!.species, confidence: 0, status: "Active" }] : [],
      suggestedAnimal: animal,
      severity: d.aiSuggestion?.severity ?? null,
      aiUnavailable: d.aiUnavailable,
      live: true,
    }
  })
  // The API returns oldest first.
  if (sort === "newest") items.reverse()
  return { items, triagedToday: 0 }
}

/** `GET /observations/{id}/ai-result`; 404 means the AI produced no result. */
async function loadAiResult(id: number): Promise<ObservationAiResultDto | null> {
  try {
    return await aiApi().aiResult(id)
  } catch (e) {
    if (isApiError(e) && e.status === 404) return null
    throw e
  }
}

export async function getTriageInfo(item: QueueItem): Promise<TriageInfo> {
  const ai = await loadAiResult(numericId(item.observation.id, "observation"))
  const candidates: QueueCandidate[] = []
  if (ai?.matchedStayId) {
    const known = item.candidates.find((c) => c.animal.id === String(ai.matchedStayId))
    if (known) candidates.push({ ...known, confidence: ai.matchConfidence ?? 0 })
    else {
      try {
        const stay = await animalsApi.get(ai.matchedStayId)
        candidates.push({ animal: toAnimal(stay), speciesName: stay.species, confidence: ai.matchConfidence ?? 0, status: "Active" })
      } catch {
        // Matched animal no longer readable (released or out of scope) — leave it out.
      }
    }
  }
  for (const c of item.candidates) if (!candidates.some((x) => x.animal.id === c.animal.id)) candidates.push(c)
  return {
    candidates,
    suggestedAction: routingActionOf(ai?.suggestedAction) ?? item.observation.ai?.suggestedAction ?? null,
    suggestedCaseId: ai?.suggestedCaseId != null ? String(ai.suggestedCaseId) : null,
    rationale: ai?.rationale ?? "",
    signs: ai ? ai.signs.map((s) => s.code) : (item.observation.ai?.signs.map((s) => s.code) ?? []),
    severity: ai?.severity ?? item.severity ?? null,
    extracted: [ai?.foodExtracted ? `Food: ${ai.foodExtracted}` : "", ai?.stoolExtracted ? `Stool: ${ai.stoolExtracted}` : ""].filter(
      Boolean
    ),
    hasAiResult: Boolean(ai),
  }
}

/** Open and closed cases of an animal (`GET /cases`, filtered client-side — the list has no animal filter). */
export async function caseOptionsForAnimal(animalId: string): Promise<{ open: QueueCaseOption[]; reopenable: QueueCaseOption[] }> {
  const stayId = Number(animalId)
  const rows = (await listCaseDtos()).filter((d) => d.animal.id === stayId || d.healthCase.animalId === stayId)
  const opt = (d: (typeof rows)[number]): QueueCaseOption => ({
    id: d.healthCase.id,
    title: d.healthCase.finding,
    status: caseStatusOf(d.healthCase.status),
    closedAt: fromEpoch(d.healthCase.closedAt),
  })
  return {
    open: rows.filter((d) => caseStatusOf(d.healthCase.status) !== "closed").map(opt),
    reopenable: rows.filter((d) => caseStatusOf(d.healthCase.status) === "closed").map(opt),
  }
}

export interface RouteInput {
  animalId: string
  action: RoutingAction
  caseId: string | null
  finding?: string
  clinicalSystem?: ClinicalSystem | null
  signs?: string[]
}

export async function routeObservation(observationId: string, input: RouteInput): Promise<{ caseId: string | null }> {
  if ((input.action === "update_case" || input.action === "reopen_case") && !input.caseId)
    throw new ApiError("VALIDATION", "Pick the case to update.", "caseId")
  if (input.action === "new_case") {
    if (!input.finding?.trim()) throw new ApiError("VALIDATION", "Describe the finding for the new case.", "finding")
    if (!input.clinicalSystem) throw new ApiError("VALIDATION", "Pick the body system.", "clinicalSystem")
  }
  const res = await aiApi().route(numericId(observationId, "observation"), {
    action: TO_API[input.action],
    stayId: numericId(input.animalId, "animal"),
    caseId: input.action === "update_case" || input.action === "reopen_case" ? input.caseId : null,
    finding: input.action === "new_case" ? input.finding!.trim() : null,
    clinicalSystem: input.action === "new_case" ? (input.clinicalSystem ?? null) : null,
    confirmedSigns: input.signs ?? [],
  })
  return { caseId: res.caseNumber ?? (res.caseId != null ? String(res.caseId) : null) }
}

export async function recentAnimals(): Promise<{ animal: Animal; speciesName: string; viewedAt: string }[]> {
  const rows = await timelineApi.recentAnimals()
  return rows.map((r) => ({ animal: briefAnimal(r), speciesName: r.species, viewedAt: fromUtc(r.viewedAt) ?? r.viewedAt }))
}

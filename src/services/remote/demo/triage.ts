/**
 * Demo stand-in for the three AI routing endpoints while the backend hasn't finished them
 * (API mode with NEXT_PUBLIC_AI_ROUTING=demo, the default):
 *   GET  /observations/review-queue
 *   GET  /observations/{id}/ai-result     (404 = no AI result)
 *   POST /observations/{id}/route
 *
 * Every response has the exact DTO shape from the Postman collection, so the real mappers in
 * ../triage.ts and the Review UI run unchanged; switching to the live endpoints is only the flag.
 * The queue is built on the live staying animals; the observation text and AI output are made up.
 * Routing is kept in memory only: nothing is written to the API, and a page reload brings the
 * queue back. When the cases are demo data too (./cases.ts), routing opens, updates or reopens a
 * demo case, so the result shows on the Cases screens.
 */
import { ApiError } from "@/lib/errors"

import { isDemoData } from "../../api/config"
import type {
  ApiRoutingAction,
  ConfirmRoutingRequest,
  ConfirmRoutingResponse,
  ObservationAiResultDto,
  ReviewQueueItemDto,
} from "../../api/types"
import { routeIntoDemoCase } from "./cases"
import { demoStays, isoDateDaysAgo, isoMinutesAgo, nth, resetDemoStays } from "./shared"

type DemoAnimal = NonNullable<ReviewQueueItemDto["animal"]>

interface Template {
  id: number
  minutesAgo: number
  text: string
  submittedBy: { id: number; name: string }
  /** Index into the animal list; null = the AI couldn't match any animal. */
  animal: number | null
  aiUnavailable?: boolean
  status?: "review" | "awaiting-confirmation"
  confidence: number | null
  severity: string | null
  action: ApiRoutingAction | null
  signs: string[]
  food?: string
  stool?: string
  onsetDaysAgo?: number
  rationale: string
}

/** Observation ids start at 9001 so they can't be confused with real ones in logs. */
const TEMPLATES: Template[] = [
  {
    id: 9001,
    minutesAgo: 25,
    text: "Not interested in breakfast, left most of the bowl. Lying at the back of the run, slow to get up.",
    submittedBy: { id: 10, name: "Officer John" },
    animal: 0,
    confidence: 0.62,
    severity: "moderate",
    action: "new-case",
    signs: ["lethargy", "anorexia"],
    food: "ate about a quarter",
    onsetDaysAgo: 0,
    rationale: "Reduced appetite with low activity since this morning; no open case covers it. Suggest a new GI case.",
  },
  {
    id: 9002,
    minutesAgo: 70,
    text: "Soft stool again in the PM clean, a bit of mucus. Still eating fine.",
    submittedBy: { id: 11, name: "Contractor Mei" },
    animal: 1,
    status: "awaiting-confirmation",
    confidence: 0.71,
    severity: "mild",
    action: "update-case",
    signs: ["soft-stool", "mucus-in-stool"],
    food: "ate all",
    stool: "soft, mucus",
    onsetDaysAgo: 2,
    rationale: "Stool change is ongoing; it matches an open GI finding for this animal if one exists, otherwise add to the timeline.",
  },
  {
    id: 9003,
    minutesAgo: 140,
    text: "Cat in the corner suite sneezing a few times, clear discharge from the left eye.",
    submittedBy: { id: 10, name: "Officer John" },
    animal: null,
    confidence: null,
    severity: "mild",
    action: "new-case",
    signs: ["sneezing", "ocular-discharge"],
    onsetDaysAgo: 1,
    rationale:
      "No name or kennel in the note and several cats share the block, so the animal couldn't be matched. Respiratory signs suggest a new case.",
  },
  {
    id: 9004,
    minutesAgo: 210,
    text: "Scratching at the right ear during walk, shaking head.",
    submittedBy: { id: 12, name: "Officer Jane" },
    animal: 2,
    confidence: 0.55,
    severity: "mild",
    action: "timeline-only",
    signs: ["ear-scratching", "head-shaking"],
    onsetDaysAgo: 0,
    rationale: "Single episode with no discharge noted; log to the timeline and recheck at the next inspection.",
  },
  {
    id: 9005,
    minutesAgo: 320,
    text: "Vomited once after lunch, seems bright now.",
    submittedBy: { id: 11, name: "Contractor Mei" },
    animal: 0,
    aiUnavailable: true,
    confidence: null,
    severity: null,
    action: null,
    signs: [],
    rationale: "",
  },
]

const routed = new Set<number>()
let demoCaseSeq = 900

async function demoAnimals(): Promise<DemoAnimal[]> {
  return (await demoStays()).map((a) => ({ stayId: a.id, name: a.name, species: a.species, kennelCode: a.kennelCode }))
}

const pick = (animals: DemoAnimal[], i: number | null) => (i === null ? null : nth(animals, i))

function template(id: number): Template {
  const t = TEMPLATES.find((x) => x.id === id)
  if (!t || routed.has(id)) throw new ApiError("NOT_FOUND", "Observation not found.", undefined, 404)
  return t
}

export const demoTriageApi = {
  /** `GET /observations/review-queue` — oldest first. */
  async reviewQueue(): Promise<ReviewQueueItemDto[]> {
    const animals = await demoAnimals()
    return TEMPLATES.filter((t) => !routed.has(t.id))
      .sort((a, b) => b.minutesAgo - a.minutesAgo)
      .map((t) => ({
        id: t.id,
        text: t.text,
        submittedAt: isoMinutesAgo(t.minutesAgo),
        status: t.status ?? "review",
        aiUnavailable: Boolean(t.aiUnavailable),
        submittedBy: t.submittedBy,
        animal: pick(animals, t.animal),
        aiSuggestion: t.aiUnavailable ? null : { suggestedAction: t.action, severity: t.severity, signs: t.signs },
      }))
  },

  /** `GET /observations/{id}/ai-result` — 404 when the AI produced nothing. */
  async aiResult(id: number): Promise<ObservationAiResultDto> {
    const t = template(id)
    if (t.aiUnavailable) throw new ApiError("NOT_FOUND", `No AI result found for observation ${id}.`, undefined, 404)
    const animal = pick(await demoAnimals(), t.animal)
    return {
      observationId: t.id,
      matchedStayId: animal?.stayId ?? null,
      matchConfidence: animal ? t.confidence : null,
      foodExtracted: t.food ?? null,
      stoolExtracted: t.stool ?? null,
      onsetDate: t.onsetDaysAgo != null ? isoDateDaysAgo(t.onsetDaysAgo) : null,
      severity: t.severity,
      suggestedAction: t.action,
      suggestedCaseId: null,
      rationale: t.rationale,
      signs: t.signs.map((code) => ({ code })),
    }
  },

  /** `POST /observations/{id}/route` — same validation as the collection's 400/404/409 examples; kept in memory. */
  async route(id: number, body: ConfirmRoutingRequest): Promise<ConfirmRoutingResponse> {
    if (routed.has(id)) throw new ApiError("CONFLICT", "Observation has already been routed.", undefined, 409)
    const t = template(id)
    if (body.action === "new-case" && !body.finding)
      throw new ApiError("VALIDATION", "finding is required when action is new-case.", "finding", 400)
    if ((body.action === "update-case" || body.action === "reopen-case") && body.caseId == null)
      throw new ApiError("VALIDATION", `caseId is required when action is ${body.action}.`, "caseId", 400)
    const caseNumber =
      body.action === "timeline-only"
        ? null
        : isDemoData("cases")
          ? await routeIntoDemoCase({ ...body, action: body.action, text: t.text })
          : body.action === "new-case"
            ? `C-DEMO-${String(++demoCaseSeq).padStart(4, "0")}`
            : String(body.caseId)
    routed.add(id)
    const submittedAt = isoMinutesAgo(t.minutesAgo)
    return {
      observation: {
        id: t.id,
        stayId: body.stayId,
        text: t.text,
        submittedBy: t.submittedBy.id,
        submittedAt,
        source: "staff",
        status: "routed",
        aiUnavailable: Boolean(t.aiUnavailable),
        readyAt: submittedAt,
        media: [],
      },
      action: body.action,
      caseId: null,
      caseNumber,
    }
  },
}

/** Test hook: forget routed items and the cached animal list. */
export function resetTriageDemo(): void {
  routed.clear()
  resetDemoStays()
  demoCaseSeq = 900
}

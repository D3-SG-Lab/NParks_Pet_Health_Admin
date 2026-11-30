/**
 * Operations dashboard on the real API:
 * - animals in quarantine and today's inspections (`GET /animals?status=active-monitoring`,
 *   `GET /animals/{id}/inspections`) → Active animals, session checks, abnormal/overdue rows;
 * - `GET /cases` → Open cases, overdue follow-ups and one row per open case;
 * - `GET /observations/review-queue` → Needs review.
 */
import { SESSIONS } from "@/config/app"
import { currentSession, fromUtc, nowISO, stayProgress, todayISO } from "@/lib/clock"
import { fmtTime } from "@/lib/format"
import type { AiSummary, Inspection, Session } from "@/types/domain"

import type { AnimalStayDto } from "../api/types"
import { arrivalsByDay, type DashboardData, type UnwellRow, type UnwellStatus } from "../dashboard"
import type { CheckInfo } from "../derive"
import { listCases } from "./cases"
import { findingsText, loadLiveHealth } from "./health"
import { checkFromInspections, toAnimal } from "./mappers"
import { aiRoutingUnavailable } from "../api/config"
import { listReviewQueue } from "./triage"

export type LiveCounts = DashboardData["counts"]

export interface LiveDashboard {
  counts: LiveCounts
  rows: UnwellRow[]
  notices: string[]
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function nextAction(check: Record<Session, CheckInfo>, session: Session): UnwellRow["nextAction"] {
  const abnormal = (["PM", "AM"] as const).find((s) => check[s].state === "abnormal")
  if (abnormal) return { label: `Review ${abnormal} findings`, tone: "danger", dueAt: null }
  const order: Session[] = session === "AM" ? ["AM", "PM"] : ["PM"]
  for (const s of order) {
    const c = check[s]
    if (c.state === "overdue") return { label: `${s} check overdue`, tone: "danger", dueAt: null }
    if (c.state === "due") return { label: `${s} check due by ${SESSIONS[s].due}`, tone: "default", dueAt: null }
  }
  if (check.AM.state === "not_applicable" && check.PM.state === "not_applicable")
    return { label: "No checks due today", tone: "default", dueAt: null }
  return { label: "Today’s checks done", tone: "default", dueAt: null }
}

function toRow(stay: AnimalStayDto, insps: Inspection[] | null, today: string, session: Session): UnwellRow {
  const animal = toAnimal(stay)
  const todays = (insps ?? []).filter((i) => i.date === today).sort((a, b) => a.at.localeCompare(b.at))
  const check = {
    AM: checkFromInspections(animal, insps ?? [], today, "AM"),
    PM: checkFromInspections(animal, insps ?? [], today, "PM"),
  }
  const latest = todays.at(-1)
  const anyAbnormal = todays.some((i) => i.abnormalCount > 0)
  const status: UnwellStatus = anyAbnormal ? "abnormal" : "monitoring"

  const bullets: AiSummary["bullets"] =
    insps === null
      ? [{ text: "Today’s inspections couldn’t be loaded.", citations: [] }]
      : todays.length
        ? todays.map((i) => ({ text: `${i.session} check ${fmtTime(i.at)}: ${findingsText(i)}`, citations: [] }))
        : [{ text: "No inspections recorded today.", citations: [] }]
  const updatedAt = latest?.at ?? fromUtc(stay.updatedAt) ?? nowISO()
  const { day, total } = stayProgress(stay.arrivalDate, stay.releaseDate ?? "", today)

  return {
    animal,
    speciesName: stay.species,
    status,
    caseId: null,
    aiSummary:
      insps === null
        ? "Inspections couldn’t be loaded"
        : latest
          ? `${latest.session} ${fmtTime(latest.at)} · ${capitalise(findingsText(latest))}`
          : "No checks recorded today",
    assigneeId: null,
    assigneeName: "",
    nextAction: insps === null ? { label: "—", tone: "default", dueAt: null } : nextAction(check, session),
    updatedAt,
    stay: { day, total },
    summary: { bullets, updatedAt },
    filters: [],
  }
}

export async function getLiveDashboard(): Promise<LiveDashboard> {
  const today = todayISO()
  const session = currentSession()
  const [health, casesRes, queueRes] = await Promise.all([
    loadLiveHealth(),
    listCases({ filter: "open" }).then(
      (r) => ({ ok: true as const, items: r.items }),
      () => ({ ok: false as const, items: [] })
    ),
    // AI routing endpoints switched off: skip the queue (no count, no error notice).
    aiRoutingUnavailable()
      ? { ok: true as const, count: 0 }
      : listReviewQueue("oldest").then(
          (r) => ({ ok: true as const, count: r.items.length }),
          () => ({ ok: false as const, count: 0 })
        ),
  ])
  const staying = health.animals.map((h) => h.stay)
  let sessionDone = 0
  let sessionTotal = 0
  let sessionOverdue = 0

  let amDue = 0
  let pmDue = 0
  let expected = 0
  let failed = 0
  const rows: UnwellRow[] = []
  health.animals.forEach(({ stay, animal, inspections }) => {
    if (inspections === null) {
      failed++
      rows.push(toRow(stay, null, today, session))
      return
    }
    const insps = inspections.filter((i) => i.date === today)
    for (const s of ["AM", "PM"] as const) {
      const check = checkFromInspections(animal, insps, today, s)
      if (check.state === "not_applicable") continue
      if (s === session) {
        sessionTotal++
        if (check.state === "done" || check.state === "abnormal") sessionDone++
        if (check.state === "overdue") sessionOverdue++
      }
      expected++
      if (check.state === "due" || check.state === "overdue") {
        if (s === "AM") amDue++
        else pmDue++
      }
    }
    rows.push(toRow(stay, insps, today, session))
  })

  // One row per open case; animals without a case only when today's check is abnormal or overdue.
  const caseRows: UnwellRow[] = casesRes.items.map((c) => {
    const h = health.animals.find((a) => a.animal.id === c.animal.id)
    const { day, total } = stayProgress(c.animal.arrivalDate, c.animal.releaseDate, today)
    return {
      animal: h?.animal ?? c.animal,
      speciesName: c.speciesName,
      status: c.case.status === "needs_review" ? "needs_review" : "open",
      caseId: c.case.id,
      aiSummary: c.case.title,
      assigneeId: c.case.assigneeId,
      assigneeName: c.assigneeName,
      nextAction: c.nextAction,
      updatedAt: c.case.updatedAt,
      stay: { day, total },
      summary: { bullets: [{ text: c.case.title, citations: [] }], updatedAt: c.case.updatedAt },
      filters: [],
    }
  })
  const withCase = new Set(caseRows.map((r) => r.animal.id))
  const animalRows = rows.filter((r) => !withCase.has(r.animal.id) && (r.status === "abnormal" || r.nextAction.tone === "danger"))
  const blocks = [...new Set(staying.map((s) => s.kennelBlock))].sort()
  const openCases = casesRes.items
  return {
    counts: {
      activeAnimals: staying.length,
      arrivalsToday: staying.filter((s) => s.arrivalDate === today).length,
      arrivalsByDay: arrivalsByDay(
        staying.map((s) => s.arrivalDate),
        today
      ),
      blocks: blocks.length > 1 ? `${blocks[0]}–${blocks.at(-1)}` : (blocks[0] ?? "—"),
      checksDue: amDue + pmDue,
      checksDueAM: amDue,
      checksDuePM: pmDue,
      checksDoneRatio: expected ? (expected - amDue - pmDue) / expected : 0,
      session,
      sessionDone,
      sessionTotal,
      sessionOverdue,
      openCases: openCases.length,
      casesUpdatedToday: openCases.filter((c) => c.case.updatedAt.startsWith(today)).length,
      followUpsOverdue: openCases.reduce((n, c) => n + (c.overdueFollowUps ?? 0), 0),
      needsReview: queueRes.count,
    },
    rows: [...caseRows, ...animalRows],
    notices: [
      ...(failed
        ? [`Today’s inspections couldn’t be loaded for ${failed} animal${failed === 1 ? "" : "s"}, so “Checks due” leaves them out.`]
        : []),
      ...health.notices.filter((n) => !n.startsWith("Inspections")),
      ...(casesRes.ok ? [] : ["Cases couldn’t be loaded from the API."]),
      ...(queueRes.ok ? [] : ["The review queue couldn’t be loaded from the API."]),
    ],
  }
}

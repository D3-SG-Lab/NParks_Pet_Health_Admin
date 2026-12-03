/**
 * Demo stand-in for the medication endpoints (API mode with NEXT_PUBLIC_MEDICATION_DATA=demo, the default):
 *   GET  /medication/animals?date              animals with an active schedule, overdue first
 *   GET  /animals/{id}/medication?date         dose slots with computed status
 *   POST /medication/administrations           record a dose (409 on a duplicate slot)
 *
 * Responses have the collection's DTO shapes, so ../medication.ts maps them unchanged. Schedules sit
 * on the live staying animals; recorded doses are kept in memory until the page reloads.
 */
import { now, nowISO, parseLocal, todayISO } from "@/lib/clock"
import { ApiError } from "@/lib/errors"
import { getSessionUserId } from "@/stores/session-store"

import { animalsApi } from "../../api/api-client"
import type {
  AnimalMedicationDayDto,
  AnimalStayDto,
  DoseSlotDto,
  MedicationAdministrationDto,
  MedicationAnimalSummaryDto,
  RecordAdministrationRequest,
} from "../../api/types"
import { demoStays, isoDateDaysAgo, nth, toMedicationAnimal } from "./shared"

interface Schedule {
  id: number
  /** Index into the staying animals. */
  animal: number
  item: string
  dose: string
  frequency: string
  times: string[]
  startDaysAgo: number
  endInDays: number
}

const SCHEDULES: Schedule[] = [
  {
    id: 801,
    animal: 0,
    item: "Amoxicillin",
    dose: "250 mg",
    frequency: "2x daily",
    times: ["08:00", "18:00"],
    startDaysAgo: 2,
    endInDays: 5,
  },
  { id: 802, animal: 0, item: "Probiotic paste", dose: "1 tube", frequency: "1x daily", times: ["12:00"], startDaysAgo: 2, endInDays: 3 },
  {
    id: 803,
    animal: 1,
    item: "Chloramphenicol eye drops",
    dose: "1 drop, left eye",
    frequency: "3x daily",
    times: ["07:00", "13:00", "19:00"],
    startDaysAgo: 1,
    endInDays: 6,
  },
  { id: 804, animal: 3, item: "Meloxicam", dose: "0.5 ml", frequency: "1x daily", times: ["09:00"], startDaysAgo: 3, endInDays: 2 },
]

/** Doses already given when the demo starts: earlier than now, on these schedules. */
const SEEDED_GIVEN: { schedule: number; time: string; by: string; remarks: string | null }[] = [
  { schedule: 801, time: "08:00", by: "Officer John", remarks: "Given with food" },
  { schedule: 803, time: "07:00", by: "Contractor Mei", remarks: null },
]

/** Due window either side of the dose time; after it the dose is overdue. */
const WINDOW_MS = 60 * 60_000

let given: Map<string, MedicationAdministrationDto> | null = null
let admSeq = 500

const key = (scheduleId: number, slot: string) => `${scheduleId}|${slot}`

function me(): string {
  const id = /^api-aqc_staff-(\d+)$/.exec(getSessionUserId() ?? "")?.[1] ?? "1"
  return `Officer ${id}`
}

async function administrations(): Promise<Map<string, MedicationAdministrationDto>> {
  if (!given) {
    const stays = await demoStays()
    const today = todayISO()
    const now = parseLocal(nowISO()).getTime()
    given = new Map()
    for (const g of SEEDED_GIVEN) {
      const s = SCHEDULES.find((x) => x.id === g.schedule)!
      const slot = `${today}T${g.time}`
      const at = parseLocal(slot).getTime() + 10 * 60_000
      if (at > now) continue
      given.set(key(s.id, slot), {
        id: ++admSeq,
        scheduleId: s.id,
        animalId: nth(stays, s.animal).id,
        slot,
        administeredAt: at,
        by: g.by,
        remarks: g.remarks,
      })
    }
  }
  return given
}

/** Schedules per stay id, after spreading them over the live animals. */
async function schedulesByStay(): Promise<Map<number, Schedule[]>> {
  const stays = await demoStays()
  const map = new Map<number, Schedule[]>()
  for (const s of SCHEDULES) {
    const stayId = nth(stays, s.animal).id
    map.set(stayId, [...(map.get(stayId) ?? []), s])
  }
  return map
}

function activeOn(s: Schedule, date: string): boolean {
  return date >= isoDateDaysAgo(s.startDaysAgo) && date <= isoDateDaysAgo(-s.endInDays)
}

function slotsFor(schedules: Schedule[], date: string, adm: Map<string, MedicationAdministrationDto>): DoseSlotDto[] {
  const now = parseLocal(nowISO()).getTime()
  return schedules
    .filter((s) => activeOn(s, date))
    .flatMap((s) =>
      s.times.map((time): DoseSlotDto => {
        const slot = `${date}T${time}`
        const administration = adm.get(key(s.id, slot)) ?? null
        const t = parseLocal(slot).getTime()
        const status = administration ? "administered" : now > t + WINDOW_MS ? "overdue" : now >= t - WINDOW_MS ? "due" : "upcoming"
        return {
          slot,
          scheduleId: s.id,
          item: s.item,
          dose: s.dose,
          frequency: s.frequency,
          startDate: isoDateDaysAgo(s.startDaysAgo),
          endDate: isoDateDaysAgo(-s.endInDays),
          time,
          status,
          administration,
        }
      })
    )
    .sort((a, b) => a.time.localeCompare(b.time))
}

async function stayOf(stayId: number): Promise<AnimalStayDto> {
  return (await demoStays()).find((s) => s.id === stayId) ?? (await animalsApi.get(stayId))
}

export const demoMedicationApi = {
  async animals(date: string): Promise<MedicationAnimalSummaryDto[]> {
    const [byStay, adm, stays] = await Promise.all([schedulesByStay(), administrations(), demoStays()])
    return stays
      .filter((a) => byStay.get(a.id)?.some((s) => activeOn(s, date)))
      .map((a) => {
        const slots = slotsFor(byStay.get(a.id)!, date, adm)
        return {
          animal: toMedicationAnimal(a),
          scheduleCount: new Set(slots.map((s) => s.scheduleId)).size,
          dueCount: slots.filter((s) => s.status === "due").length,
          overdueCount: slots.filter((s) => s.status === "overdue").length,
        }
      })
      .sort((a, b) => b.overdueCount - a.overdueCount)
  },

  async day(stayId: number, date: string): Promise<AnimalMedicationDayDto> {
    const [byStay, adm, stay] = await Promise.all([schedulesByStay(), administrations(), stayOf(stayId)])
    const slots = slotsFor(byStay.get(stayId) ?? [], date, adm)
    return { animal: toMedicationAnimal(stay), scheduleCount: new Set(slots.map((s) => s.scheduleId)).size, slots }
  },

  async recordAdministration(body: RecordAdministrationRequest): Promise<MedicationAdministrationDto> {
    const schedule = SCHEDULES.find((s) => s.id === body.scheduleId)
    const time = body.slot.slice(11, 16)
    if (!schedule || !schedule.times.includes(time) || !activeOn(schedule, body.slot.slice(0, 10)))
      throw new ApiError("NOT_FOUND", "Dose slot not found.", undefined, 404)
    const adm = await administrations()
    if (adm.has(key(schedule.id, body.slot))) throw new ApiError("CONFLICT", "This dose has already been recorded.", undefined, 409)
    const stays = await demoStays()
    const dto: MedicationAdministrationDto = {
      id: ++admSeq,
      scheduleId: schedule.id,
      animalId: nth(stays, schedule.animal).id,
      slot: body.slot,
      administeredAt: now().getTime(),
      by: me(),
      remarks: body.remarks,
    }
    adm.set(key(schedule.id, body.slot), dto)
    return dto
  },
}

/** Forget recorded doses (tests). */
export function resetMedicationDemo(): void {
  given = null
  admSeq = 500
}

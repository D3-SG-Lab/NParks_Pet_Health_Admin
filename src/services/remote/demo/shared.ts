/**
 * Shared pieces of the demo API stand-ins (./triage.ts, ./cases.ts, ./medication.ts).
 *
 * Demo responses are built on the live staying animals so names, kennels and links match the
 * rest of the app; when the list can't be read (or is empty) the collection's example animals
 * are used instead. All demo state lives in memory and resets on page reload.
 */
import { now, todayISO } from "@/lib/clock"

import { animalsApi } from "../../api/api-client"
import type { AnimalStayDto, MedicationAnimalDto } from "../../api/types"

const FALLBACK: AnimalStayDto[] = [
  fallback(1, "Buddy", "Dog", "Male", "A-01"),
  fallback(2, "Mochi", "Cat", "Female", "C-03"),
  fallback(3, "Luna", "Cat", "Female", "C-05"),
]

function fallback(
  id: number,
  name: string,
  species: AnimalStayDto["species"],
  sex: AnimalStayDto["sex"],
  kennelCode: string
): AnimalStayDto {
  return {
    id,
    name,
    kennelId: id,
    kennelCode,
    kennelBlock: kennelCode.slice(0, 1),
    species,
    sex,
    countryCode: "SG",
    countryName: "Singapore",
    microchip: `9000820000000${id}`,
    dateOfBirth: "2021-01-15",
    arrivalDate: isoDateDaysAgo(6),
    releaseDate: isoDateDaysAgo(-24),
    status: "active-monitoring",
    createdBy: 1,
    createdAt: `${isoDateDaysAgo(6)}T01:00:00Z`,
    updatedAt: `${isoDateDaysAgo(6)}T01:00:00Z`,
  }
}

let staysPromise: Promise<AnimalStayDto[]> | null = null

/** The live staying animals (read once per page load), else the collection's example animals. */
export function demoStays(): Promise<AnimalStayDto[]> {
  staysPromise ??= animalsApi
    .list()
    .then((rows) => rows.filter((a) => a.status === "staying" || a.status === "active-monitoring"))
    .catch(() => [])
    .then((rows) => (rows.length > 0 ? rows : FALLBACK))
  return staysPromise
}

/** Picks the i-th animal, wrapping round when there are fewer animals than demo records. */
export const nth = <T>(list: T[], i: number): T => list[i % list.length]

/** The shorter animal record the case and medication endpoints return. */
export function toMedicationAnimal(a: AnimalStayDto): MedicationAnimalDto {
  return {
    id: a.id,
    name: a.name,
    kennel: a.kennelCode,
    species: a.species,
    sex: a.sex,
    countryCode: a.countryCode,
    microchip: a.microchip,
    dateOfBirth: a.dateOfBirth,
    arrivalDate: a.arrivalDate,
    releaseDate: a.releaseDate,
    status: a.status,
    today: { arrivalExam: "done", amInspection: "done", pmInspection: "due" },
  }
}

/** "YYYY-MM-DDTHH:mm:ssZ", `min` minutes before now. */
export function isoMinutesAgo(min: number): string {
  return new Date(now().getTime() - min * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z")
}

/** Local "YYYY-MM-DD", `days` days before today (negative = in the future). */
export function isoDateDaysAgo(days: number): string {
  const d = new Date(`${todayISO()}T12:00:00`)
  d.setDate(d.getDate() - days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** Epoch ms, `hours` hours before now. */
export const epochHoursAgo = (hours: number) => now().getTime() - hours * 3_600_000

/** Forget the cached animal list (tests). */
export function resetDemoStays(): void {
  staysPromise = null
}

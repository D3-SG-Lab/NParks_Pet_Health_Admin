"use client"

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { ArrowLeft, ArrowRight, History } from "lucide-react"

import { Segmented } from "@/components/common/filters"
import { DatePicker } from "@/components/forms/date-picker"
import { Field, FormError } from "@/components/forms/field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { addDays, todayISO } from "@/lib/clock"
import { isApiError } from "@/lib/errors"
import { fmtDate, fmtMicrochip } from "@/lib/format"
import { cn } from "@/lib/utils"
import { useServiceMutation } from "@/lib/query"
import { availableKennels, createArrival } from "@/services/animals"
import { isApiMode } from "@/services/api/config"
import { getReferenceData, listCountries } from "@/services/reference"
import type { Animal } from "@/types/domain"

/**
 * API mode follows `POST /animals`: species is Dog | Cat | Other, sex may be
 * Unknown, origin is an ISO country code, and the stay takes an arrival date.
 * Breed and planned release date have no API field, so they are not shown.
 */
const API = isApiMode()

/** Field rules mirror the service validation (BE-009 data dictionary). */
const schema = z
  .object({
    name: z.string().trim().min(1, "Enter the pet name.").max(40, "Keep the name under 40 characters."),
    speciesId: z.string().min(1, "Pick a species."),
    breed: z.string().trim().max(60, "Keep the breed under 60 characters."),
    sex: z.enum(["M", "F", "U"], { message: "Pick the sex." }),
    // Optional in the API (`dateOfBirth` may be null); required by the mock's data dictionary.
    dateOfBirth: API ? z.string() : z.string().min(1, "Enter the date of birth."),
    origin: z.string().min(1, "Pick the country of origin."),
    microchip: z
      .string()
      .transform((v) => v.replace(/\s/g, ""))
      .pipe(z.string().regex(/^\d{15}$/, "Microchip must be 15 digits.")),
    kennelCode: z.string().min(1, "Pick a kennel or room."),
    releaseDate: z.string(),
    arrivalDate: z.string(),
  })
  .superRefine((v, ctx) => {
    const today = todayISO()
    if (v.dateOfBirth && v.dateOfBirth >= today)
      ctx.addIssue({ code: "custom", path: ["dateOfBirth"], message: "Date of birth must be in the past." })
    if (API) {
      if (!v.arrivalDate) ctx.addIssue({ code: "custom", path: ["arrivalDate"], message: "Enter the arrival date." })
      else if (v.arrivalDate > today)
        ctx.addIssue({ code: "custom", path: ["arrivalDate"], message: "Arrival date can’t be in the future." })
      if (!v.releaseDate) ctx.addIssue({ code: "custom", path: ["releaseDate"], message: "Enter the planned release date." })
      else if (v.arrivalDate && v.releaseDate <= v.arrivalDate)
        ctx.addIssue({ code: "custom", path: ["releaseDate"], message: "Release date must be after the arrival date." })
      return
    }
    if (!v.releaseDate) ctx.addIssue({ code: "custom", path: ["releaseDate"], message: "Enter the release date." })
    else if (v.releaseDate <= today)
      ctx.addIssue({ code: "custom", path: ["releaseDate"], message: "Release date must be after today’s arrival." })
  })
type FormInput = z.input<typeof schema>
type FormValues = z.output<typeof schema>
const FIELDS = [
  "name",
  "speciesId",
  "breed",
  "sex",
  "dateOfBirth",
  "origin",
  "microchip",
  "kennelCode",
  "releaseDate",
  "arrivalDate",
] as const

const EMPTY: FormInput = {
  name: "",
  speciesId: "",
  breed: "",
  sex: "F",
  dateOfBirth: "",
  origin: "",
  microchip: "",
  kennelCode: "",
  releaseDate: "",
  arrivalDate: "",
}

function readDraft(key: string): FormInput | null {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const draft = { ...EMPTY, ...(JSON.parse(raw) as Partial<FormInput>) }
    // Only offer a restore when something meaningful was typed.
    return draft.name || draft.speciesId || draft.microchip || draft.origin || draft.dateOfBirth ? draft : null
  } catch {
    return null
  }
}

export type ArrivalStep = 1 | 2 | 3

const STEP_FIELDS: Record<1 | 2, (keyof FormInput)[]> = {
  1: ["name", "microchip", "speciesId", "sex", "dateOfBirth", "origin", "breed"],
  2: ["kennelCode", "releaseDate", "arrivalDate"],
}

/**
 * New arrival: 1 Animal · 2 Kennel · 3 Confirm. The draft is kept if the user
 * leaves the screen. Registering the stay leads on to the arrival exam.
 */
export function ArrivalDetailsForm({
  userId,
  step,
  onStep,
  onCreated,
  onCancel,
}: {
  userId: string
  step: ArrivalStep
  onStep: (step: ArrivalStep) => void
  onCreated: (animal: Animal) => void
  onCancel: () => void
}) {
  const draftKey = `aqc-arrival-draft-${userId}`
  const [restored, setRestored] = useState<FormInput | null>(() => readDraft(draftKey))
  const form = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: restored ?? { ...EMPTY, arrivalDate: API ? todayISO() : "" },
  })
  const ref = useQuery({ queryKey: ["reference"], queryFn: getReferenceData })
  const countries = useQuery({ queryKey: ["countries"], queryFn: listCountries, staleTime: 60 * 60_000 })
  const speciesId = useWatch({ control: form.control, name: "speciesId" })
  const values = useWatch({ control: form.control })
  const kennels = useQuery({
    queryKey: ["available-kennels", speciesId],
    queryFn: () => availableKennels(speciesId),
    enabled: Boolean(speciesId),
  })

  // Persist the draft to localStorage on every change.
  useEffect(() => {
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(values))
    } catch {
      // storage blocked — drafts are best-effort
    }
  }, [values, draftKey])

  const clearDraft = () => {
    try {
      window.localStorage.removeItem(draftKey)
    } catch {
      // ignore
    }
  }

  const create = useServiceMutation((v: FormValues) => createArrival(v), {
    success: (a) => `${a.kennelCode} · ${a.name} registered — complete the arrival exam`,
    silentError: true,
    onSuccess: (a) => {
      clearDraft()
      onCreated(a)
    },
    onError: (e) => {
      const field = isApiError(e) ? FIELDS.find((f) => f === e.field) : undefined
      form.setError(field ?? "root", { message: e.message })
    },
  })

  const species = (ref.data?.species ?? []).filter((s) => s.enabled)
  const e = form.formState.errors

  // Errors returned by the service jump back to the step that owns the field.
  useEffect(() => {
    const failed = Object.keys(e).find((k) => k !== "root") as keyof FormInput | undefined
    if (!failed) return
    if (STEP_FIELDS[1].includes(failed) && step !== 1) onStep(1)
    else if (STEP_FIELDS[2].includes(failed) && step === 3) onStep(2)
  }, [e, step, onStep])

  const next = async () => {
    if (step === 3) return
    const ok = await form.trigger(STEP_FIELDS[step])
    if (ok) onStep((step + 1) as ArrivalStep)
  }

  const speciesName = species.find((x) => x.id === values.speciesId)?.name ?? "—"
  const countryName = countries.data?.find((c) => c.code === values.origin)?.name ?? values.origin ?? "—"
  const kennel = kennels.data?.find((k) => k.code === values.kennelCode)

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault()
        if (step === 3) void form.handleSubmit((v) => create.mutate(v))(ev)
        else void next()
      }}
      noValidate
      className="space-y-6"
    >
      {restored && step === 1 ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-info-soft px-4 py-3 text-sm text-info">
          <History className="size-4" aria-hidden />
          <span className="flex-1">Draft restored from your last visit.</span>
          <Button
            type="button"
            size="sm"
            variant="link"
            className="text-info"
            onClick={() => {
              clearDraft()
              setRestored(null)
              form.reset(EMPTY)
            }}
          >
            Discard draft
          </Button>
        </div>
      ) : null}

      <section
        className={cn("rounded-2xl bg-card p-6 shadow-[var(--shadow-card)] sm:p-8", step !== 1 && "hidden")}
        aria-label="About the animal"
      >
        <h2 className="text-section mb-6">About the animal</h2>
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Name" htmlFor="ar-name" error={e.name?.message}>
            <Input id="ar-name" autoComplete="off" aria-invalid={Boolean(e.name)} {...form.register("name")} />
          </Field>
          <Field label="Microchip" htmlFor="ar-mc" error={e.microchip?.message}>
            <Controller
              control={form.control}
              name="microchip"
              render={({ field }) => (
                <Input
                  id="ar-mc"
                  inputMode="numeric"
                  className="font-mono"
                  placeholder="900 1234 5678 0000"
                  aria-invalid={Boolean(e.microchip)}
                  value={fmtMicrochip(field.value)}
                  onChange={(ev) => field.onChange(ev.target.value.replace(/[^\d]/g, "").slice(0, 15))}
                  onBlur={field.onBlur}
                />
              )}
            />
          </Field>
          <Field label="Species" error={e.speciesId?.message} className="md:col-span-2">
            <Controller
              control={form.control}
              name="speciesId"
              render={({ field }) => (
                <Segmented
                  ariaLabel="Species"
                  className="self-start"
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v)
                    form.setValue("kennelCode", "")
                    const s = species.find((x) => x.id === v)
                    if (!API && s) form.setValue("releaseDate", addDays(todayISO(), s.defaultStayDays))
                  }}
                  options={species.map((s) => ({ value: s.id, label: s.name }))}
                />
              )}
            />
          </Field>
          <div className="grid gap-5 md:col-span-2 md:grid-cols-3">
            <Field label="Sex" error={e.sex?.message}>
              <Controller
                control={form.control}
                name="sex"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" aria-label="Sex" aria-invalid={Boolean(e.sex)}>
                      <SelectValue placeholder="Choose" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="M">Male</SelectItem>
                      <SelectItem value="F">Female</SelectItem>
                      {API ? <SelectItem value="U">Unknown</SelectItem> : null}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field label="Date of birth" error={e.dateOfBirth?.message}>
              <Controller
                control={form.control}
                name="dateOfBirth"
                render={({ field }) => (
                  <DatePicker
                    value={field.value}
                    onChange={field.onChange}
                    max={addDays(todayISO(), -1)}
                    invalid={Boolean(e.dateOfBirth)}
                    ariaLabel="Date of birth"
                  />
                )}
              />
            </Field>
            <Field label="Arriving from" error={e.origin?.message}>
              <Controller
                control={form.control}
                name="origin"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" aria-label="Arriving from" aria-invalid={Boolean(e.origin)}>
                      <SelectValue placeholder="Choose country" />
                    </SelectTrigger>
                    <SelectContent>
                      {countries.isError ? (
                        <div className="px-3 py-2 text-sm text-destructive">Couldn’t load countries: {countries.error.message}</div>
                      ) : (
                        (countries.data ?? []).map((c) => (
                          <SelectItem key={c.code} value={c.code}>
                            {c.name}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </div>
          {API ? null : (
            <Field label="Breed" htmlFor="ar-breed" error={e.breed?.message} className="md:col-span-2" hint="Optional">
              <Input id="ar-breed" {...form.register("breed")} />
            </Field>
          )}
        </div>
      </section>

      <section className={cn("rounded-2xl bg-card p-6 shadow-[var(--shadow-card)] sm:p-8", step !== 2 && "hidden")} aria-label="Kennel">
        <h2 className="text-section mb-6">Kennel</h2>
        <div className="grid gap-5 md:grid-cols-2">
          <Field
            label="Kennel"
            error={e.kennelCode?.message}
            className="md:col-span-2"
            hint={
              !speciesId
                ? "Pick a species first."
                : API
                  ? "Active kennels without a staying animal."
                  : "Free kennels that take this species. Out-of-service kennels are hidden."
            }
          >
            <Controller
              control={form.control}
              name="kennelCode"
              render={({ field }) =>
                kennels.isError ? (
                  <p className="text-sm text-destructive">Couldn’t load kennels: {kennels.error.message}</p>
                ) : kennels.isFetching && !kennels.data ? (
                  <p className="text-sm text-muted-foreground">Loading kennels…</p>
                ) : (kennels.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">{speciesId ? "No free kennel takes this species." : ""}</p>
                ) : (
                  <div role="radiogroup" aria-label="Kennel" className="flex flex-wrap gap-2">
                    {(kennels.data ?? []).map((k) => {
                      const selected = field.value === k.code
                      return (
                        <button
                          key={k.code}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => field.onChange(k.code)}
                          className={cn(
                            "inline-flex h-11 items-center gap-2 rounded-full border px-4 text-[15px] font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
                            selected ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-card hover:bg-subtle"
                          )}
                        >
                          {k.code}
                          <span className={cn("text-[13px] font-medium", selected ? "text-white/70" : "text-muted-foreground")}>
                            {API ? k.blockCode : k.type}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )
              }
            />
          </Field>
          {API ? (
            <Field label="Arrival date" error={e.arrivalDate?.message}>
              <Controller
                control={form.control}
                name="arrivalDate"
                render={({ field }) => (
                  <DatePicker
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    max={todayISO()}
                    invalid={Boolean(e.arrivalDate)}
                    ariaLabel="Arrival date"
                  />
                )}
              />
            </Field>
          ) : null}
          <Field
            label="Planned release"
            error={e.releaseDate?.message}
            hint={API ? "Must be after the arrival date." : "Defaults to the species’ standard stay."}
          >
            <Controller
              control={form.control}
              name="releaseDate"
              render={({ field }) => (
                <DatePicker
                  value={field.value}
                  onChange={field.onChange}
                  min={addDays(API && values.arrivalDate ? values.arrivalDate : todayISO(), 1)}
                  invalid={Boolean(e.releaseDate)}
                  ariaLabel="Release date"
                />
              )}
            />
          </Field>
        </div>
      </section>

      <section className={cn("rounded-2xl bg-card p-6 shadow-[var(--shadow-card)] sm:p-8", step !== 3 && "hidden")} aria-label="Confirm">
        <h2 className="text-section mb-6">Confirm</h2>
        <dl className="grid gap-x-8 gap-y-4 text-[15px] sm:grid-cols-2">
          {[
            ["Name", values.name || "—", 1],
            ["Microchip", values.microchip ? fmtMicrochip(values.microchip) : "—", 1],
            ["Species", speciesName, 1],
            ["Sex", values.sex === "M" ? "Male" : values.sex === "F" ? "Female" : "Unknown", 1],
            ["Date of birth", values.dateOfBirth ? fmtDate(values.dateOfBirth) : "—", 1],
            ["Arriving from", countryName, 1],
            ...(API ? [] : [["Breed", values.breed || "—", 1] as const]),
            ["Kennel", kennel ? `${kennel.code} · ${API ? kennel.blockCode : kennel.type}` : values.kennelCode || "—", 2],
            ...(API ? [["Arrival date", values.arrivalDate ? fmtDate(values.arrivalDate) : "—", 1] as const] : []),
            ["Planned release", values.releaseDate ? fmtDate(values.releaseDate) : "—", API ? 1 : 2],
          ].map(([label, value, s]) => (
            <div key={String(label)} className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="flex items-baseline gap-3 text-right font-semibold">
                <span className={label === "Microchip" ? "font-mono" : undefined}>{value}</span>
                <button
                  type="button"
                  onClick={() => onStep(s as ArrivalStep)}
                  className="text-[13px] font-semibold text-link hover:underline"
                >
                  Edit
                </button>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-[13px] text-muted-foreground">After registering, record the arrival exam to start daily monitoring.</p>
      </section>

      <FormError message={e.root?.message} />

      <div className="flex items-center justify-between gap-3">
        {step === 1 ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={() => onStep((step - 1) as ArrivalStep)}>
            <ArrowLeft /> Back
          </Button>
        )}
        <Button type="submit" loading={create.isPending}>
          {step === 1 ? (
            <>
              Continue: kennel <ArrowRight />
            </>
          ) : step === 2 ? (
            <>
              Continue: confirm <ArrowRight />
            </>
          ) : (
            "Register arrival"
          )}
        </Button>
      </div>
    </form>
  )
}

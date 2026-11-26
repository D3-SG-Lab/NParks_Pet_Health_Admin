"use client"

import { useQuery } from "@tanstack/react-query"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"

import { Segmented } from "@/components/common/filters"
import { DatePicker } from "@/components/forms/date-picker"
import { Field } from "@/components/forms/field"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { todayISO } from "@/lib/clock"
import { isApiError } from "@/lib/errors"
import { useServiceMutation } from "@/lib/query"
import { availableKennels, updateAnimal } from "@/services/animals"
import type { Animal } from "@/types/domain"

import { COUNTRIES } from "./animal-bits"

const schema = z.object({
  name: z.string().trim().min(1, "Enter the pet name.").max(40, "Keep the name under 40 characters."),
  breed: z.string().trim().max(60, "Keep the breed under 60 characters."),
  sex: z.enum(["M", "F"]),
  dateOfBirth: z.string().min(1, "Enter the date of birth."),
  origin: z.string().min(1, "Pick the country of origin."),
  microchip: z
    .string()
    .transform((v) => v.replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{15}$/, "Microchip must be 15 digits.")),
  kennelCode: z.string().min(1, "Pick a kennel."),
  releaseDate: z.string().min(1, "Enter the release date."),
})
type FormInput = z.input<typeof schema>
type FormValues = z.output<typeof schema>
const FIELDS = ["name", "breed", "sex", "dateOfBirth", "origin", "microchip", "kennelCode", "releaseDate"] as const

/** "Edit details" drawer (record "⋯" menu). `focus="kennel"` is the "Move kennel" entry point. */
export function AnimalEditDialog({
  animal,
  open,
  onOpenChange,
  focus,
}: {
  animal: Animal
  open: boolean
  onOpenChange: (o: boolean) => void
  focus?: "kennel"
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-[480px]">
        {open ? <EditForm animal={animal} onClose={() => onOpenChange(false)} focus={focus} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function EditForm({ animal, onClose, focus }: { animal: Animal; onClose: () => void; focus?: "kennel" }) {
  const kennels = useQuery({
    queryKey: ["available-kennels", animal.speciesId, animal.id],
    queryFn: () => availableKennels(animal.speciesId, animal.id),
  })
  const form = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: animal.name,
      breed: animal.breed,
      // Editing is mock-only (the API has no update endpoint); mock animals are always M or F.
      sex: animal.sex === "U" ? undefined : animal.sex,
      dateOfBirth: animal.dateOfBirth,
      origin: animal.origin,
      microchip: animal.microchip,
      kennelCode: animal.kennelCode,
      releaseDate: animal.releaseDate,
    },
  })
  const save = useServiceMutation((v: FormValues) => updateAnimal(animal.id, v), {
    success: "Animal profile updated",
    silentError: true,
    onSuccess: onClose,
    onError: (e) => {
      const field = isApiError(e) ? FIELDS.find((f) => f === e.field) : undefined
      form.setError(field ?? "root", { message: e.message })
    },
  })
  const e = form.formState.errors
  const kennelOptions = Array.from(new Set([animal.kennelCode, ...(kennels.data ?? []).map((k) => k.code)])).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  )

  return (
    <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="flex min-h-full flex-col">
      <SheetHeader className="text-left">
        <SheetTitle>{focus === "kennel" ? `Move ${animal.name}` : `Edit ${animal.name}`}</SheetTitle>
        <SheetDescription className="sr-only">Changes are audited with before and after values.</SheetDescription>
      </SheetHeader>
      <div className="grid gap-5 px-7 py-5 sm:grid-cols-2">
        <Field label="Name" htmlFor="ed-name" error={e.name?.message} className="sm:col-span-2">
          <Input id="ed-name" aria-invalid={Boolean(e.name)} {...form.register("name")} />
        </Field>
        <Field
          label="Microchip"
          htmlFor="ed-mc"
          error={e.microchip?.message}
          className="sm:col-span-2"
          hint={animal.stayStatus === "active" ? "Locked during an active stay." : undefined}
        >
          <Input
            id="ed-mc"
            inputMode="numeric"
            className="font-mono read-only:bg-muted read-only:text-foreground/70"
            readOnly={animal.stayStatus === "active"}
            aria-invalid={Boolean(e.microchip)}
            {...form.register("microchip")}
          />
        </Field>
        <Field label="Breed" htmlFor="ed-breed" error={e.breed?.message} className="sm:col-span-2">
          <Input id="ed-breed" {...form.register("breed")} />
        </Field>
        <Field label="Breed" htmlFor="ed-breed" error={e.breed?.message}>
          <Input id="ed-breed" {...form.register("breed")} />
        </Field>
        <Field label="Sex">
          <Controller
            control={form.control}
            name="sex"
            render={({ field }) => (
              <Segmented
                ariaLabel="Sex"
                className="w-full"
                value={field.value}
                onChange={field.onChange}
                options={[
                  { value: "M", label: "Male" },
                  { value: "F", label: "Female" },
                ]}
              />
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
                max={todayISO()}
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
                <SelectTrigger className="w-full" aria-label="Country of origin">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from(new Set([animal.origin, ...COUNTRIES])).map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field label="Kennel" error={e.kennelCode?.message} hint="Only free kennels that take this species are listed.">
          <Controller
            control={form.control}
            name="kennelCode"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger className="w-full" aria-label="Kennel" autoFocus={focus === "kennel"}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {kennelOptions.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k}
                      {k === animal.kennelCode ? " (current)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field label="Planned release" error={e.releaseDate?.message} className="sm:col-span-2">
          <Controller
            control={form.control}
            name="releaseDate"
            render={({ field }) => (
              <DatePicker
                value={field.value}
                onChange={field.onChange}
                min={animal.arrivalDate}
                invalid={Boolean(e.releaseDate)}
                ariaLabel="Release date"
              />
            )}
          />
        </Field>
      </div>
      {e.root?.message ? <p className="mx-7 rounded-xl bg-destructive-tile px-4 py-3 text-sm text-destructive">{e.root.message}</p> : null}
      <SheetFooter className="flex-row justify-end pt-4">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          Save changes
        </Button>
      </SheetFooter>
    </form>
  )
}

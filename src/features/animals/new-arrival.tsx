"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { Check } from "lucide-react"

import { AnimalAvatar } from "@/components/common/avatars"
import { BackLink } from "@/components/common/page-header"
import { PanelSkeleton, QueryError } from "@/components/common/states"
import { KennelCode } from "@/components/common/status-chip"
import { Panel } from "@/components/common/surfaces"
import { RequirePermission } from "@/components/layout/require-permission"
import { Button } from "@/components/ui/button"
import { useUser } from "@/hooks/use-session"
import { cn } from "@/lib/utils"
import { getAnimal } from "@/services/animals"

import { ArrivalDetailsForm, type ArrivalStep } from "./arrival-details-form"
import { ArrivalExamForm } from "./arrival-exam-form"

const STEPS = ["Animal", "Kennel", "Confirm"] as const

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-3" aria-label="Progress">
      {STEPS.map((label, i) => {
        const n = i + 1
        const done = n < step
        const current = n === step
        return (
          <li key={label} className="flex items-center gap-3">
            {i > 0 ? <span className="h-px w-8 bg-border-strong sm:w-12" aria-hidden /> : null}
            <span aria-current={current ? "step" : undefined} className="flex items-center gap-2.5 text-[15px]">
              <span
                className={cn(
                  "inline-flex size-7 items-center justify-center rounded-full text-[13px] font-semibold",
                  done || current ? "bg-primary text-primary-foreground" : "bg-muted text-foreground/70"
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} /> : n}
              </span>
              <span className={cn(current ? "font-semibold text-foreground" : "text-foreground/70")}>{label}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** New arrival (Animal · Kennel · Confirm), then the arrival exam. `?animal=<id>` resumes at the exam. */
export function NewArrival() {
  return (
    <RequirePermission permission="arrival" page="New arrival">
      <NewArrivalFlow />
    </RequirePermission>
  )
}

function NewArrivalFlow() {
  const router = useRouter()
  const params = useSearchParams()
  const user = useUser()
  const animalId = params.get("animal")
  const [step, setStep] = useState<ArrivalStep>(1)
  const q = useQuery({ queryKey: ["animal", animalId], queryFn: () => getAnimal(animalId as string), enabled: Boolean(animalId) })

  if (animalId) {
    return (
      <div className="mx-auto max-w-[860px] space-y-6">
        <BackLink href={`/animals/${animalId}`} label={q.data?.row.animal.name ?? "Animal"} />
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">Arrival · baseline exam</p>
          <h1 className="sm:text-page-title text-[28px] leading-9 font-bold tracking-[-0.02em]">Arrival exam</h1>
        </div>
        <Panel className="p-6 sm:p-8">
          {q.isPending ? (
            <PanelSkeleton lines={6} className="p-0" />
          ) : q.isError ? (
            <QueryError error={q.error} onRetry={() => q.refetch()} />
          ) : q.data.row.animal.stayStatus !== "arriving" ? (
            <div className="space-y-3 py-6 text-center">
              <p className="font-semibold">The arrival exam for {q.data.row.animal.name} is already complete.</p>
              <Button asChild>
                <Link href={`/animals/${q.data.row.animal.id}`}>Open animal</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center gap-3.5 rounded-2xl bg-muted px-4 py-3">
                <AnimalAvatar name={q.data.row.animal.name} speciesId={q.data.row.animal.speciesId} className="bg-card" />
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold">
                    {q.data.row.animal.name} <KennelCode code={q.data.row.animal.kennelCode} className="bg-card" />
                  </p>
                  <p className="text-[13px] text-muted-foreground">
                    {q.data.row.speciesName} · {q.data.row.animal.origin}
                  </p>
                </div>
              </div>
              <ArrivalExamForm animal={q.data.row.animal} onCompleted={() => router.push(`/animals/${q.data.row.animal.id}`)} />
            </div>
          )}
        </Panel>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[860px] space-y-6">
      <BackLink href="/animals" label="Animals" />
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">Step {step} of 3</p>
          <h1 className="sm:text-page-title text-[28px] leading-9 font-bold tracking-[-0.02em]">New arrival</h1>
        </div>
        <Stepper step={step} />
      </div>
      <ArrivalDetailsForm
        userId={user.id}
        step={step}
        onStep={setStep}
        onCreated={(a) => router.replace(`/animals/new?animal=${a.id}`)}
        onCancel={() => router.push("/animals")}
      />
    </div>
  )
}

"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { Check, Info, X } from "lucide-react"

import { BackLink } from "@/components/common/page-header"
import { PanelSkeleton, QueryError } from "@/components/common/states"
import { StatusChip } from "@/components/common/status-chip"
import { Panel } from "@/components/common/surfaces"
import { Field, FormError } from "@/components/forms/field"
import { RequirePermission } from "@/components/layout/require-permission"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { CloseCaseDialog } from "@/features/cases/case-dialogs"
import { todayISO } from "@/lib/clock"
import { errorMessage } from "@/lib/errors"
import { fmtDate, fmtDayMonth, fmtMicrochip } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { cn } from "@/lib/utils"
import { getAnimal, releaseAnimal, type AnimalDetail } from "@/services/animals"
import { isApiMode } from "@/services/api/config"

type Tone = "blocker" | "warning" | "info" | "ok"

function CheckRow({ tone, title, sub, action }: { tone: Tone; title: string; sub: string; action?: React.ReactNode }) {
  const icon = {
    blocker: { el: <X className="size-4" />, cls: "bg-destructive-soft text-destructive" },
    warning: { el: <span className="text-sm font-bold">!</span>, cls: "bg-warning-soft text-warning" },
    info: { el: <Info className="size-4" />, cls: "bg-info-soft text-info" },
    ok: { el: <Check className="size-4" strokeWidth={3} />, cls: "bg-success-soft text-success" },
  }[tone]
  return (
    <li className={cn("flex items-center gap-4 rounded-2xl px-4 py-3.5", tone === "blocker" && "bg-destructive-tile")}>
      <span className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full", icon.cls)} aria-hidden>
        {icon.el}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">{title}</p>
        <p className="text-[13px] text-muted-foreground">{sub}</p>
      </div>
      {action}
    </li>
  )
}

/** Release an animal: pre-release checks (open cases block), release details, confirm. */
export function ReleaseAnimal() {
  return (
    <RequirePermission permission="arrival" page="Release animal">
      <ReleaseLoader />
    </RequirePermission>
  )
}

function ReleaseLoader() {
  const { id } = useParams<{ id: string }>()
  const q = useQuery({ queryKey: ["animal", id], queryFn: () => getAnimal(id) })
  if (q.isPending)
    return (
      <Panel>
        <PanelSkeleton lines={8} className="p-7" />
      </Panel>
    )
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn’t load this animal" />
  return <ReleaseForm detail={q.data} />
}

function ReleaseForm({ detail }: { detail: AnimalDetail }) {
  const router = useRouter()
  const api = isApiMode()
  const { row, cases, medications } = detail
  const a = row.animal
  const openCases = cases.filter((c) => c.status !== "closed")
  const [closing, setClosing] = useState<string | null>(null)
  const [collectedBy, setCollectedBy] = useState("")
  const [handover, setHandover] = useState("")
  const [certificate, setCertificate] = useState<File | null>(null)
  const [certError, setCertError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const today = todayISO()
  const early = a.releaseDate && today < a.releaseDate
  const checkedToday = [row.am, row.pm].some((c) => c.state === "done" || c.state === "abnormal")
  const blockers = openCases.length

  const release = useServiceMutation(
    () =>
      releaseAnimal(
        a.id,
        [
          collectedBy.trim() && `Collected by ${collectedBy.trim()}.`,
          handover.trim(),
          certificate && `Health certificate: ${certificate.name}.`,
        ]
          .filter(Boolean)
          .join(" ")
      ),
    {
      success: `${a.name} released`,
      silentError: true,
      onSuccess: () => router.push(`/animals/${a.id}`),
    }
  )

  const submit = () => {
    if (!api && !certificate) {
      setCertError("Attach the health certificate (PDF).")
      return
    }
    release.mutate()
  }

  if (a.stayStatus === "released") {
    return (
      <div className="mx-auto max-w-[860px] space-y-6">
        <BackLink href={`/animals/${a.id}`} label={a.name} />
        <Panel className="p-8 text-center">
          <p className="text-lg font-semibold">{a.name} was already released.</p>
          <Button asChild className="mt-4">
            <Link href={`/animals/${a.id}`}>Open animal</Link>
          </Button>
        </Panel>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[860px] space-y-6">
      <BackLink href={`/animals/${a.id}`} label={a.name} />
      <div>
        <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">
          {[
            a.kennelCode,
            a.releaseDate ? `Day ${row.stay.day} of ${row.stay.total}` : `Day ${row.stay.day}`,
            a.releaseDate && `planned release ${fmtDayMonth(a.releaseDate)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <h1 className="sm:text-page-title text-[28px] leading-9 font-bold tracking-[-0.02em]">Release {a.name}</h1>
      </div>

      <Panel className="p-6 sm:p-7">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-section">Before release</h2>
          {blockers ? (
            <StatusChip tone="danger">
              {blockers} blocker{blockers === 1 ? "" : "s"}
            </StatusChip>
          ) : (
            <StatusChip tone="success">Ready</StatusChip>
          )}
        </div>
        <ul className="space-y-1">
          {openCases.map((c) => (
            <CheckRow
              key={c.id}
              tone="blocker"
              title={`Open case ${c.id} · ${c.title}`}
              sub="Close the case before release"
              action={
                <Button variant="outline" size="sm" onClick={() => setClosing(c.id)}>
                  Close case
                </Button>
              }
            />
          ))}
          {checkedToday ? (
            <CheckRow tone="ok" title="Inspected today" sub="A check was recorded on the day of release" />
          ) : (
            <CheckRow
              tone="warning"
              title="No inspection today"
              sub="Record a check on the day of release"
              action={
                <Button variant="outline" size="sm" asChild>
                  <Link href="/inspections">Record now</Link>
                </Button>
              }
            />
          )}
          {medications.length ? (
            <CheckRow
              tone="info"
              title={`${medications.length} medication schedule${medications.length === 1 ? "" : "s"} active`}
              sub={api ? "Check them before handing over" : "They stop automatically on release"}
            />
          ) : null}
          <CheckRow tone="ok" title="Microchip on record" sub={`Matches arrival record · ${fmtMicrochip(a.microchip)}`} />
        </ul>
      </Panel>

      <Panel className="p-6 sm:p-7">
        <h2 className="text-section mb-5">Release details</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Release date">
            <Input value={`${fmtDate(today)}${early ? " · early release" : ""}`} readOnly className="read-only:bg-card" />
          </Field>
          {api ? null : (
            <Field label="Collected by" htmlFor="rel-by">
              <Input id="rel-by" placeholder="Owner or agent name" value={collectedBy} onChange={(e) => setCollectedBy(e.target.value)} />
            </Field>
          )}
          {api ? null : (
            <Field label="Handover note" htmlFor="rel-note" className="sm:col-span-2">
              <Textarea
                id="rel-note"
                rows={3}
                placeholder="Anything the owner should know"
                value={handover}
                onChange={(e) => setHandover(e.target.value)}
              />
            </Field>
          )}
          {api ? (
            <p className="text-[13px] text-muted-foreground sm:col-span-2">The release is recorded with today’s date.</p>
          ) : (
            <Field label="Health certificate" error={certError ?? undefined} className="sm:col-span-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className={cn(
                  "flex h-16 w-full items-center justify-center rounded-2xl border border-dashed text-[15px] transition-colors hover:bg-subtle",
                  certError ? "border-destructive bg-destructive-tile" : "border-border-strong"
                )}
              >
                {certificate ? (
                  <span className="font-semibold">{certificate.name}</span>
                ) : (
                  <span>
                    <span className="font-semibold">Attach health certificate</span>{" "}
                    <span className="text-muted-foreground">· PDF, required</span>
                  </span>
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf"
                className="sr-only"
                aria-label="Health certificate PDF"
                onChange={(e) => {
                  setCertificate(e.target.files?.[0] ?? null)
                  setCertError(null)
                }}
              />
            </Field>
          )}
        </div>
      </Panel>

      <FormError message={release.error ? errorMessage(release.error) : null} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" asChild>
          <Link href={`/animals/${a.id}`}>Cancel</Link>
        </Button>
        <div className="flex items-center gap-4">
          {blockers ? <span className="text-sm font-medium text-destructive">Close case {openCases[0].id} to continue</span> : null}
          <Button onClick={submit} disabled={blockers > 0} loading={release.isPending}>
            Release animal
          </Button>
        </div>
      </div>

      {closing ? <CloseCaseDialog open onOpenChange={(o) => !o && setClosing(null)} caseId={closing} /> : null}
    </div>
  )
}

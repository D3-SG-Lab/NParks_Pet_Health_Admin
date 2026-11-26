"use client"

import { useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeftRight, ArrowRight, ClipboardCheck, Download, ExternalLink, MoreHorizontal, Pencil } from "lucide-react"
import { toast } from "sonner"

import { AiSummaryCard } from "@/components/common/ai-card"
import { ApiNotices } from "@/components/common/api-banners"
import { AnimalAvatar } from "@/components/common/avatars"
import { BackLink } from "@/components/common/page-header"
import { PanelSkeleton, QueryError } from "@/components/common/states"
import { StatusChip } from "@/components/common/status-chip"
import { DetailList, Panel, ProgressBar } from "@/components/common/surfaces"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { NewObservationDialog } from "@/features/observations/new-observation-dialog"
import { usePermission } from "@/hooks/use-session"
import { fmtAge, fmtDayMonth, fmtDayShort, fmtMicrochip, fmtTime } from "@/lib/format"
import { ANIMAL_STATUS } from "@/lib/status"
import { cn } from "@/lib/utils"
import { getAnimal, type AnimalDetail as Detail } from "@/services/animals"
import { isApiMode } from "@/services/api/config"
import type { CheckInfo } from "@/services/derive"
import { format } from "date-fns"
import { parseLocal } from "@/lib/clock"

import { AnimalEditDialog } from "./animal-edit-dialog"
import { HealthRecord, type TimelineFocus } from "./health-record"

const SEX_LABEL = { M: "Male", F: "Female", U: "Sex unknown" } as const

/** Small summary tile under the header ("Medication · Ear drops overdue · Was due 09:00"). */
function InfoTile({
  label,
  title,
  sub,
  tone = "default",
  href,
  linkLabel,
}: {
  label: string
  title: string
  sub?: string
  tone?: "default" | "danger" | "muted"
  href?: string
  linkLabel?: string
}) {
  return (
    <div className={cn("rounded-2xl bg-card px-6 py-5 shadow-[var(--shadow-card)]", tone === "danger" && "ring-1 ring-destructive-border")}>
      <p className="text-[13px] font-medium text-foreground/70">{label}</p>
      <p
        className={cn(
          "mt-1.5 truncate text-base font-semibold",
          tone === "danger" ? "text-destructive" : tone === "muted" ? "text-muted-foreground" : "text-foreground"
        )}
      >
        {title}
      </p>
      {href && linkLabel ? (
        <Link href={href} className="mt-1 inline-flex items-center gap-1 text-[13px] font-semibold text-link hover:underline">
          {linkLabel} <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      ) : sub ? (
        <p className="mt-1 truncate text-[13px] text-muted-foreground">{sub}</p>
      ) : null}
    </div>
  )
}

/** "Next check" tile: the next due/overdue session plus what's already done today. */
function nextCheck(am: CheckInfo, pm: CheckInfo): { title: string; sub: string; tone: "default" | "danger" | "muted" } {
  const done = [am, pm].filter((c) => (c.state === "done" || c.state === "abnormal") && c.at)
  const doneText = done.map((c) => `${c.session} done at ${fmtTime(c.at!)}`).join(" · ")
  const overdue = [am, pm].find((c) => c.state === "overdue")
  if (overdue) return { title: `${overdue.session} inspection overdue`, sub: `Was due ${overdue.dueTime}`, tone: "danger" }
  const due = [am, pm].find((c) => c.state === "due")
  if (due) return { title: `${due.session} inspection · ${due.dueTime}`, sub: doneText || "Not started today", tone: "default" }
  if (am.state === "not_applicable" && pm.state === "not_applicable")
    return { title: "No checks today", sub: "Arrival exam first", tone: "muted" }
  return { title: "Today’s checks done", sub: doneText, tone: "default" }
}

/** Animal profile & health record. */
export function AnimalDetail() {
  const { id } = useParams<{ id: string }>()
  const q = useQuery({ queryKey: ["animal", id], queryFn: () => getAnimal(id) })

  if (q.isPending) {
    return (
      <div className="space-y-6">
        <Panel>
          <PanelSkeleton lines={3} className="p-7" />
        </Panel>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Panel>
            <PanelSkeleton lines={8} className="p-7" />
          </Panel>
          <Panel>
            <PanelSkeleton lines={5} className="p-7" />
          </Panel>
        </div>
      </div>
    )
  }
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn’t load this animal" />
  return <DetailView detail={q.data} />
}

function DetailView({ detail }: { detail: Detail }) {
  const router = useRouter()
  const canArrive = usePermission("arrival")
  const canRecord = usePermission("record")
  const { row, exam, cases, medications, summary } = detail
  const a = row.animal
  const released = a.stayStatus === "released"
  const arriving = a.stayStatus === "arriving"
  const st = ANIMAL_STATUS[row.status]
  const openCase = cases.find((c) => c.status !== "closed")
  const [edit, setEdit] = useState<null | "details" | "kennel">(null)
  const [obsOpen, setObsOpen] = useState(false)
  const [focus, setFocus] = useState<TimelineFocus | null>(null)
  // The API has no endpoint to edit a stay or move its kennel.
  const canEdit = canArrive && !released && !isApiMode()

  const cite = (refId: string) => {
    if (refId.startsWith("ms-")) {
      router.push("/medication")
      return
    }
    if (/^C-/.test(refId)) {
      router.push(`/cases/${encodeURIComponent(refId)}`)
      return
    }
    setFocus((f) => ({ refId, nonce: (f?.nonce ?? 0) + 1 }))
    toast.info("Showing the source record")
  }

  const med =
    medications.find((m) => m.nextDose?.state === "overdue") ?? medications.find((m) => m.nextDose?.state === "due") ?? medications[0]
  const medTile = !med
    ? { title: "None active", sub: "No medication or supplements", tone: "muted" as const }
    : med.nextDose?.state === "overdue"
      ? { title: `${med.schedule.item} overdue`, sub: `Was due ${med.nextDose.time}`, tone: "danger" as const }
      : med.nextDose?.state === "due"
        ? { title: `${med.schedule.item} · ${med.nextDose.time}`, sub: `${med.schedule.dose} · ${med.frequency}`, tone: "default" as const }
        : { title: `${med.schedule.item} given`, sub: med.frequency, tone: "default" as const }
  const check = nextCheck(row.am, row.pm)

  return (
    <div className="space-y-6">
      <BackLink href="/animals" label="Animals" />
      <ApiNotices notices={detail.notices} />

      <Panel className="p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-5">
            <AnimalAvatar name={a.name} speciesId={a.speciesId} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-[28px] leading-9 font-bold tracking-[-0.02em] sm:text-[34px] sm:leading-10">{a.name}</h1>
                <StatusChip tone={st.tone === "abnormal" ? "warning" : st.tone} dot>
                  {st.label}
                </StatusChip>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {[
                  a.kennelCode,
                  row.speciesName,
                  [SEX_LABEL[a.sex], a.dateOfBirth ? fmtAge(a.dateOfBirth) : ""].filter(Boolean).join(" · "),
                  a.origin ? `From ${a.origin}` : "",
                ]
                  .filter(Boolean)
                  .map((t) => (
                    <span
                      key={t}
                      className="inline-flex h-7 items-center rounded-full bg-muted px-3 text-[13px] font-medium text-foreground/85"
                    >
                      {t}
                    </span>
                  ))}
              </div>
            </div>
          </div>
          <div className="flex w-full flex-col gap-4 lg:w-[360px]">
            <div className="flex items-center justify-end gap-2.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" aria-label={`More actions for ${a.name}`}>
                    <MoreHorizontal className="size-5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  {canEdit ? (
                    <DropdownMenuItem onSelect={() => setEdit("details")}>
                      <Pencil /> Edit details
                    </DropdownMenuItem>
                  ) : null}
                  {canEdit ? (
                    <DropdownMenuItem onSelect={() => setEdit("kennel")}>
                      <ArrowLeftRight /> Move kennel
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem asChild>
                    <Link href={`/animals/${a.id}/report`}>
                      <Download /> Export health record <span className="ml-auto text-xs text-muted-foreground">PDF</span>
                    </Link>
                  </DropdownMenuItem>
                  {canArrive && !released ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href={`/animals/${a.id}/release`}>
                          <ExternalLink /> Release animal…
                        </Link>
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
              {canArrive && arriving ? (
                <Button asChild>
                  <Link href={`/animals/new?animal=${a.id}`}>
                    <ClipboardCheck /> Record arrival exam
                  </Link>
                </Button>
              ) : canRecord && !released && !arriving ? (
                <Button onClick={() => setObsOpen(true)}>Add observation</Button>
              ) : null}
            </div>
            {released ? (
              <p className="text-right text-sm text-muted-foreground">
                Released {a.releasedAt ? fmtDayMonth(a.releasedAt) : ""} · arrived {fmtDayMonth(a.arrivalDate)}
              </p>
            ) : (
              <div>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-semibold">
                    {a.releaseDate ? `Day ${row.stay.day} of ${row.stay.total}` : `Day ${row.stay.day}`}
                  </span>
                  <span className="text-muted-foreground">
                    {a.releaseDate ? `Release ${fmtDayMonth(a.releaseDate)}` : "No planned release"}
                  </span>
                </div>
                {a.releaseDate ? <ProgressBar value={row.stay.ratio} className="mt-2" /> : null}
              </div>
            )}
          </div>
        </div>
      </Panel>

      {!released ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <InfoTile label="Medication" title={medTile.title} sub={medTile.sub} tone={medTile.tone} />
          <InfoTile label="Next check" title={check.title} sub={check.sub} tone={check.tone} />
          {openCase ? (
            <InfoTile
              label="Open case"
              title={`${openCase.id} · ${openCase.title}`}
              href={`/cases/${encodeURIComponent(openCase.id)}`}
              linkLabel="View case"
            />
          ) : (
            <InfoTile
              label="Open case"
              title="No open case"
              sub={arriving ? "Arrival exam pending" : "Nothing to follow up"}
              tone="muted"
            />
          )}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="order-2 min-w-0 lg:order-1">
          <HealthRecord animalId={a.id} arrivalDate={a.arrivalDate} animalLabel={`${a.kennelCode} ${a.name}`} focus={focus} />
        </div>
        <div className="order-1 space-y-6 lg:order-2">
          <AiSummaryCard summary={summary} onCite={cite} />
          <Panel className="p-6">
            <h2 className="text-section mb-4">Stay</h2>
            <DetailList
              items={[
                { label: "Arrived", value: a.arrivalDate ? format(parseLocal(a.arrivalDate), "d MMM yyyy") : "—" },
                { label: "Vet", value: exam?.vetName ?? "Exam pending" },
                { label: "Microchip", value: <span className="font-mono text-[14px] font-medium">{fmtMicrochip(a.microchip)}</span> },
                ...(exam ? [{ label: "Weight", value: `${exam.weightKg.toFixed(1)} kg` }] : []),
                ...(released && a.releasedAt ? [{ label: "Released", value: fmtDayShort(a.releasedAt) }] : []),
              ]}
            />
            {cases.some((c) => c.status === "closed") ? (
              <div className="mt-5 border-t border-border pt-4">
                <p className="mb-2 text-[13px] font-medium text-muted-foreground">Closed cases</p>
                {cases
                  .filter((c) => c.status === "closed")
                  .map((c) => (
                    <Link key={c.id} href={`/cases/${encodeURIComponent(c.id)}`} className="block truncate py-0.5 text-sm hover:underline">
                      <span className="font-semibold">{c.id}</span> · {c.title}
                    </Link>
                  ))}
              </div>
            ) : null}
          </Panel>
        </div>
      </div>

      <AnimalEditDialog
        animal={a}
        open={edit !== null}
        onOpenChange={(o) => !o && setEdit(null)}
        focus={edit === "kennel" ? "kennel" : undefined}
      />
      <NewObservationDialog open={obsOpen} onOpenChange={setObsOpen} defaultAnimalId={a.id} />
    </div>
  )
}

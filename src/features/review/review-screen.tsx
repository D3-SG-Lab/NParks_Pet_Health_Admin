"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { ArrowRight, Search, Sparkles } from "lucide-react"

import { DemoDataBanner } from "@/components/common/api-banners"
import { AnimalAvatar } from "@/components/common/avatars"
import { EvidenceViewer, MediaThumb } from "@/components/common/evidence"
import { EmptyState, PanelSkeleton, QueryError } from "@/components/common/states"
import { StatusChip } from "@/components/common/status-chip"
import { Panel } from "@/components/common/surfaces"
import { FormError } from "@/components/forms/field"
import { RequirePermission } from "@/components/layout/require-permission"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useDebounced } from "@/hooks/use-debounced"
import { errorMessage, isApiError } from "@/lib/errors"
import { fmtAge, fmtShortDateTime } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { cn } from "@/lib/utils"
import { aiRoutingUnavailable, isApiMode } from "@/services/api/config"
import type { ClinicalSystem } from "@/services/api/types"
import {
  caseOptionsForAnimal,
  getTriageInfo,
  listReviewQueue,
  searchActiveAnimals,
  skipReviewItem,
  triageObservation,
  type QueueCandidate,
  type QueueItem,
} from "@/services/observations"
import type { RoutingAction } from "@/types/domain"

import { reasonChip } from "./review-helpers"

const ACTIONS: { value: RoutingAction; label: string }[] = [
  { value: "new_case", label: "New case" },
  { value: "update_case", label: "Add to open case" },
  { value: "reopen_case", label: "Reopen closed case" },
  { value: "timeline", label: "Timeline only" },
]

const SYSTEMS: ClinicalSystem[] = ["GI", "Respiratory", "Skin", "Eyes", "Ears", "General", "Musculoskeletal"]

/** Best guess of the body system from sign codes or words ("GI-001", "ear-scratching"). */
function guessSystem(signs: string[], text: string): ClinicalSystem {
  const hay = `${signs.join(" ")} ${text}`.toLowerCase()
  if (/\bgi\b|gi-|stool|vomit|diarr|appetite|food|feed/.test(hay)) return "GI"
  if (/ear|ot-/.test(hay)) return "Ears"
  if (/eye|oc-/.test(hay)) return "Eyes"
  if (/skin|de-|lesion|itch|scratch/.test(hay)) return "Skin"
  if (/cough|sneez|nasal|breath|re-/.test(hay)) return "Respiratory"
  if (/limp|leg|ms-/.test(hay)) return "Musculoskeletal"
  return "General"
}

function Pill({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "inline-flex h-11 items-center rounded-full border px-5 text-[15px] font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
        selected ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-card text-foreground hover:bg-subtle"
      )}
    >
      {children}
    </button>
  )
}

function CandidateCard({ c, selected, onSelect }: { c: QueueCandidate; selected: boolean; onSelect: () => void }) {
  const a = c.animal
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-3.5 rounded-2xl border-2 bg-card px-5 py-4 text-left transition-colors focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
        selected ? "border-primary" : "border-border hover:border-border-strong"
      )}
    >
      <span
        className={cn(
          "inline-flex size-5 shrink-0 items-center justify-center rounded-full border-2",
          selected ? "border-primary" : "border-border-strong"
        )}
      >
        {selected ? <span className="size-2.5 rounded-full bg-primary" /> : null}
      </span>
      <AnimalAvatar name={a.name} speciesId={a.speciesId} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">
          {a.name} · {a.kennelCode}
        </span>
        <span className="block truncate text-[13px] text-muted-foreground">
          {[c.speciesName, a.dateOfBirth ? fmtAge(a.dateOfBirth) : null].filter(Boolean).join(" · ")}
        </span>
      </span>
      {c.confidence > 0 ? (
        <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-[13px] font-semibold tabular-nums">
          {Math.round(c.confidence * 100)}%
        </span>
      ) : null}
    </button>
  )
}

function AnimalSearch({ onPick }: { onPick: (c: QueueCandidate) => void }) {
  const [value, setValue] = useState("")
  const q = useDebounced(value.trim(), 200)
  const results = useQuery({ queryKey: ["animal-search", q], queryFn: () => searchActiveAnimals(q), enabled: q.length >= 1 })
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Not these? Search another animal"
        aria-label="Search another animal"
        className="h-12 w-full rounded-full border border-border-strong bg-card pr-4 pl-11 text-[15px] outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-link/15"
      />
      {q.length >= 1 ? (
        <div className="absolute inset-x-0 top-14 z-20 rounded-2xl bg-popover p-1.5 shadow-[var(--shadow-raised)] ring-1 ring-border">
          {results.isFetching && !results.data ? (
            <p className="px-3 py-2.5 text-sm text-muted-foreground">Searching…</p>
          ) : (results.data ?? []).length === 0 ? (
            <p className="px-3 py-2.5 text-sm text-muted-foreground">No active animal matches “{q}”.</p>
          ) : (
            results.data!.map((r) => (
              <button
                key={r.animal.id}
                type="button"
                onClick={() => {
                  onPick({ animal: r.animal, speciesName: r.speciesName, confidence: 0, status: "Active" })
                  setValue("")
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-muted"
              >
                <AnimalAvatar name={r.animal.name} speciesId={r.animal.speciesId} size="sm" />
                <span className="text-[15px] font-semibold">
                  {r.animal.name} · {r.animal.kennelCode}
                </span>
                <span className="text-[13px] text-muted-foreground">{r.speciesName}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}

function ReviewItem({ item, onDone, onSkip }: { item: QueueItem; onDone: () => void; onSkip: () => void }) {
  const o = item.observation
  const info = useQuery({ queryKey: ["triage-info", o.id], queryFn: () => getTriageInfo(item) })
  const [extra, setExtra] = useState<QueueCandidate[]>([])
  const [animalId, setAnimalId] = useState<string | null>(null)
  const [action, setAction] = useState<RoutingAction | null>(null)
  const [caseId, setCaseId] = useState<string | null>(null)
  const [finding, setFinding] = useState(o.text)
  const [system, setSystem] = useState<ClinicalSystem | null>(null)
  const [viewer, setViewer] = useState<number | null>(null)
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null)

  const candidates = useMemo(() => {
    const base = info.data?.candidates ?? item.candidates
    return [...base, ...extra.filter((e) => !base.some((b) => b.animal.id === e.animal.id))]
  }, [info.data, item.candidates, extra])
  const chosenAnimal = animalId ?? item.suggestedAnimal?.id ?? candidates[0]?.animal.id ?? null
  const chosenAction = action ?? info.data?.suggestedAction ?? "new_case"
  const signs = info.data?.signs ?? []
  const chosenSystem = system ?? guessSystem(signs, o.text)

  const cases = useQuery({
    queryKey: ["case-options", chosenAnimal],
    queryFn: () => caseOptionsForAnimal(chosenAnimal!),
    enabled: Boolean(chosenAnimal),
  })
  const caseChoices =
    chosenAction === "update_case" ? (cases.data?.open ?? []) : chosenAction === "reopen_case" ? (cases.data?.reopenable ?? []) : []
  const chosenCase =
    caseId && caseChoices.some((c) => c.id === caseId)
      ? caseId
      : (caseChoices.find((c) => c.id === info.data?.suggestedCaseId)?.id ?? caseChoices[0]?.id ?? null)

  const confirm = useServiceMutation(
    () =>
      triageObservation(o.id, {
        animalId: chosenAnimal!,
        action: chosenAction,
        caseId: chosenCase,
        signs: signs.map((code) => ({ code, label: code })),
        finding,
        clinicalSystem: chosenAction === "new_case" ? chosenSystem : null,
      }),
    {
      success: (r) => (r.caseId ? `Routed to ${r.caseId}` : "Added to the timeline"),
      silentError: true,
      onSuccess: onDone,
      onError: (e) => setFieldError(isApiError(e) && e.field ? { field: e.field, message: e.message } : null),
    }
  )
  const skip = useServiceMutation(() => skipReviewItem(o.id), { onSuccess: onSkip })

  const chip = reasonChip(item)
  const canConfirm = Boolean(chosenAnimal) && (chosenAction === "timeline" || chosenAction === "new_case" || Boolean(chosenCase))
  const suggestion = info.data?.rationale
    ? info.data.rationale
    : chosenAction === "update_case" || chosenAction === "reopen_case"
      ? caseChoices.length
        ? null
        : `No ${chosenAction === "update_case" ? "open" : "closed"} case for this animal.`
      : null

  return (
    <div className="space-y-8">
      <Panel className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <StatusChip tone={chip.tone === "neutral" ? "neutral" : chip.tone}>{chip.label}</StatusChip>
          <span className="text-[13px] text-muted-foreground">
            {[item.reporterName, fmtShortDateTime(o.createdAt)].filter(Boolean).join(" · ")}
          </span>
        </div>
        <blockquote className="mt-4 text-xl leading-8 font-semibold text-foreground sm:text-[26px] sm:leading-9">“{o.text}”</blockquote>
        {o.media.length ? (
          <div className="mt-5 flex flex-wrap gap-2.5">
            {o.media.map((m, i) => (
              <MediaThumb key={m.id} media={m} onClick={() => setViewer(i)} className="h-[88px] w-[124px]" />
            ))}
          </div>
        ) : null}
        {info.data?.extracted.length ? (
          <p className="mt-4 text-[13px] text-muted-foreground">AI read: {info.data.extracted.join(" · ")}</p>
        ) : null}
      </Panel>

      <section aria-labelledby="which-animal" className="space-y-3">
        <h2 id="which-animal" className="text-section">
          Which animal is it?
        </h2>
        {info.isPending ? (
          <PanelSkeleton lines={2} className="p-0" />
        ) : candidates.length === 0 ? (
          <p className="text-[15px] text-muted-foreground">The AI couldn’t suggest an animal. Search for it below.</p>
        ) : (
          <div role="radiogroup" aria-labelledby="which-animal" className="grid gap-3 md:grid-cols-2">
            {candidates.map((c) => (
              <CandidateCard key={c.animal.id} c={c} selected={chosenAnimal === c.animal.id} onSelect={() => setAnimalId(c.animal.id)} />
            ))}
          </div>
        )}
        <AnimalSearch
          onPick={(c) => {
            setExtra((x) => [...x, c])
            setAnimalId(c.animal.id)
          }}
        />
      </section>

      <section aria-labelledby="what-happens" className="space-y-3">
        <h2 id="what-happens" className="text-section">
          What should happen?
        </h2>
        <div role="radiogroup" aria-labelledby="what-happens" className="flex flex-wrap gap-2.5">
          {ACTIONS.map((a) => (
            <Pill key={a.value} selected={chosenAction === a.value} onClick={() => setAction(a.value)}>
              {a.label}
            </Pill>
          ))}
        </div>
        {suggestion ? <p className="text-[13px] text-muted-foreground">{suggestion}</p> : null}

        {chosenAction === "new_case" ? (
          <div className="grid gap-4 pt-2 md:grid-cols-[minmax(0,1fr)_220px]">
            <div>
              <label htmlFor={`finding-${o.id}`} className="mb-1.5 block text-sm font-semibold">
                Finding
              </label>
              <Input
                id={`finding-${o.id}`}
                value={finding}
                onChange={(e) => setFinding(e.target.value)}
                aria-invalid={fieldError?.field === "finding" || undefined}
              />
            </div>
            <div>
              <span className="mb-1.5 block text-sm font-semibold" id={`system-${o.id}`}>
                Body system
              </span>
              <Select value={chosenSystem} onValueChange={(v) => setSystem(v as ClinicalSystem)}>
                <SelectTrigger className="w-full" aria-labelledby={`system-${o.id}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SYSTEMS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : null}
        {(chosenAction === "update_case" || chosenAction === "reopen_case") && caseChoices.length ? (
          <div className="max-w-md pt-2">
            <span className="mb-1.5 block text-sm font-semibold" id={`case-${o.id}`}>
              Case
            </span>
            <Select value={chosenCase ?? ""} onValueChange={setCaseId}>
              <SelectTrigger className="w-full" aria-labelledby={`case-${o.id}`}>
                <SelectValue placeholder="Choose a case" />
              </SelectTrigger>
              <SelectContent>
                {caseChoices.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.id} · {c.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </section>

      <FormError message={confirm.error ? errorMessage(confirm.error) : null} />

      <div className="flex items-center justify-between gap-3 border-t border-border pt-6">
        <Button variant="outline" onClick={() => skip.mutate()} loading={skip.isPending}>
          Skip for now
        </Button>
        <Button onClick={() => confirm.mutate()} disabled={!canConfirm} loading={confirm.isPending}>
          Confirm &amp; next <ArrowRight />
        </Button>
      </div>

      <EvidenceViewer items={o.media} index={viewer} onIndexChange={setViewer} title={`Observation ${o.id}`} />
    </div>
  )
}

function ReviewQueue() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const q = useQuery({ queryKey: ["review-queue", "oldest"], queryFn: () => listReviewQueue("oldest") })
  // "Skip for now" moves an item to the back of this session's queue (API mode has no skip endpoint).
  const [skipped, setSkipped] = useState<string[]>([])
  const [done, setDone] = useState(0)
  const paramId = params.get("id")

  const items = useMemo(() => {
    const list = q.data?.items ?? []
    return [
      ...list.filter((i) => !skipped.includes(i.observation.id)),
      ...skipped.map((id) => list.find((i) => i.observation.id === id)).filter((i): i is QueueItem => Boolean(i)),
    ]
  }, [q.data, skipped])
  const index = Math.max(0, paramId ? items.findIndex((i) => i.observation.id === paramId) : 0)
  const current = items[index] ?? items[0] ?? null
  const total = items.length + done

  useEffect(() => {
    if (paramId && q.data && !items.some((i) => i.observation.id === paramId)) router.replace(pathname, { scroll: false })
  }, [paramId, q.data, items, router, pathname])

  const goFirst = () => router.replace(pathname, { scroll: false })

  return (
    <div className="mx-auto max-w-[860px] space-y-7">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">Review · AI couldn’t match these</p>
          <h1 className="sm:text-page-title text-[28px] leading-9 font-bold tracking-[-0.02em]">
            {q.isPending ? "Review" : items.length === 0 ? "All caught up" : `${done + 1} of ${total}`}
          </h1>
        </div>
        {total > 1 ? (
          <div className="mb-2 flex gap-1.5" aria-hidden>
            {Array.from({ length: Math.min(total, 12) }).map((_, i) => (
              <span
                key={i}
                className={cn("h-1.5 w-8 rounded-full", i < done ? "bg-foreground/40" : i === done ? "bg-primary" : "bg-border-strong")}
              />
            ))}
          </div>
        ) : null}
      </div>

      <DemoDataBanner area="review" />

      {q.isError ? (
        <Panel>
          <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn’t load the review queue" />
        </Panel>
      ) : q.isPending ? (
        <Panel>
          <PanelSkeleton lines={6} className="p-7" />
        </Panel>
      ) : !current ? (
        <Panel className="py-8">
          <EmptyState
            title="Nothing to review"
            description="Every observation has been matched and routed."
            action={
              <Button variant="outline" asChild>
                <Link href="/operations">Back to Today</Link>
              </Button>
            }
          />
        </Panel>
      ) : (
        <ReviewItem
          key={current.observation.id}
          item={current}
          onDone={() => {
            setDone((d) => d + 1)
            goFirst()
          }}
          onSkip={() => {
            if (isApiMode()) setSkipped((s) => [...s.filter((id) => id !== current.observation.id), current.observation.id])
            goFirst()
          }}
        />
      )}
    </div>
  )
}

/** Review: one observation at a time — pick the animal, pick what happens, confirm & next. */
export function ReviewScreen() {
  return (
    <RequirePermission permission="triage" page="Review">
      {aiRoutingUnavailable() ? <RoutingNotConnected /> : <ReviewQueue />}
    </RequirePermission>
  )
}

/** API mode while the AI routing endpoints are switched off (NEXT_PUBLIC_AI_ROUTING=off). */
function RoutingNotConnected() {
  return (
    <div className="mx-auto max-w-[860px] space-y-7">
      <div>
        <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">Review · AI couldn’t match these</p>
        <h1 className="sm:text-page-title text-[28px] leading-9 font-bold tracking-[-0.02em]">Review</h1>
      </div>
      <Panel className="flex flex-col items-center px-8 py-12 text-center">
        <span className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-info-soft text-info" aria-hidden>
          <Sparkles className="size-5" />
        </span>
        <p className="text-lg font-semibold">AI routing isn’t connected yet</p>
        <p className="mt-1.5 max-w-md text-[15px] text-muted-foreground">
          The review queue opens here once the API’s AI routing endpoints are ready. Observations are still saved and show on each animal’s
          timeline.
        </p>
        <Button variant="outline" asChild className="mt-6">
          <Link href="/operations">Back to Today</Link>
        </Button>
      </Panel>
    </div>
  )
}

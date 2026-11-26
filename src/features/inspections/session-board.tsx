"use client"

import { KennelCode, StatusDot } from "@/components/common/status-chip"
import { Panel, ProgressBar } from "@/components/common/surfaces"
import { fmtTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { BoardBlock, BoardTile } from "@/services/inspections"

/** "08:14 · stool soft" → "Stool soft"; "08:14 · 2 abnormal" → "Abnormal". */
function findingWord(label: string): string {
  const text = label.replace(/^\d\d:\d\d · /, "")
  if (/^\d+ abnormal$/.test(text) || !text) return "Abnormal"
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function RowStatus({ tile }: { tile: BoardTile }) {
  const state = tile.check?.state
  if (state === "done")
    return (
      <StatusDot tone="success" strong={false} className="font-medium tabular-nums">
        {tile.check?.at ? fmtTime(tile.check.at) : "Done"}
      </StatusDot>
    )
  if (state === "abnormal")
    return (
      <StatusDot tone="abnormal" strong={false} className="min-w-0 font-medium">
        <span className="truncate">{findingWord(tile.label)}</span>
      </StatusDot>
    )
  if (state === "overdue")
    return (
      <StatusDot tone="danger" strong={false} className="font-medium">
        Overdue
      </StatusDot>
    )
  if (state === "due")
    return (
      <StatusDot strong={false} className="text-muted-foreground">
        Due
      </StatusDot>
    )
  // Arrival exam pending, or the API couldn't load this animal's inspections.
  return (
    <StatusDot strong={false} className="min-w-0 text-muted-foreground">
      <span className="truncate">{tile.label}</span>
    </StatusDot>
  )
}

const ROW = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left"
const kennelPill = "h-7 shrink-0 border border-border-strong bg-card font-medium"

function Row({ tile, onOpen }: { tile: BoardTile; onOpen: (tile: BoardTile) => void }) {
  if (!tile.animal) {
    const note = tile.label === "Vacant" ? "Available" : tile.label
    return (
      <li className={ROW}>
        <KennelCode code={tile.kennel.code} className={kennelPill} />
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">Vacant</span>
        <StatusDot strong={false} className="min-w-0 text-muted-foreground">
          <span className="truncate">{note}</span>
        </StatusDot>
      </li>
    )
  }
  const state = tile.check?.state
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(tile)}
        aria-label={`${tile.kennel.code} ${tile.animal.name}: ${tile.label}`}
        className={cn(
          ROW,
          "transition-colors focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
          state === "abnormal"
            ? "bg-abnormal-tile hover:bg-abnormal-soft"
            : state === "overdue"
              ? "bg-destructive-soft hover:bg-destructive-soft/70"
              : "hover:bg-subtle"
        )}
      >
        <KennelCode code={tile.kennel.code} className={kennelPill} />
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">{tile.animal.name}</span>
        <span className="flex max-w-[55%] min-w-0 justify-end">
          <RowStatus tile={tile} />
        </span>
      </button>
    </li>
  )
}

export function BoardBlockCard({ block, onOpen }: { block: BoardBlock; onOpen: (tile: BoardTile) => void }) {
  const title = block.block.kind === "kennel" ? block.block.code : block.block.name
  const meta = [block.assignedTo.length ? block.assignedTo.join(", ") : null, `${block.done}/${block.expected}`].filter(Boolean).join(" · ")
  return (
    <Panel className="p-5 sm:p-6" as="div">
      <section aria-label={block.block.kind === "kennel" ? `Kennel block ${block.block.code}` : block.block.name}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-section text-foreground">{title}</h2>
          <p className="truncate text-[13px] text-muted-foreground" title={`${block.done} of ${block.expected} done`}>
            {meta}
          </p>
        </div>
        <ProgressBar value={block.expected ? block.done / block.expected : 0} className="mt-4 mb-4" />
        <ul className="-mx-2 space-y-1">
          {block.tiles.map((t) => (
            <Row key={t.kennel.code} tile={t} onOpen={onOpen} />
          ))}
        </ul>
      </section>
    </Panel>
  )
}

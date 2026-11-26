"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { Clock3, FolderOpen, Loader2, PawPrint, Search } from "lucide-react"

import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { useDebounced } from "@/hooks/use-debounced"
import { cn } from "@/lib/utils"
import { globalSearch, recentAnimals } from "@/services/animals"

/**
 * "Search animals, cases…" (Today header): kennel code, name, microchip or case
 * no. "/" focuses it (handled by the app shell). With an empty query it lists
 * the animals you opened last (API: `GET /me/recent-animals`).
 */
export function GlobalSearch({ compact, className }: { compact?: boolean; className?: string }) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const q = useDebounced(value.trim(), 200)
  const search = useQuery({ queryKey: ["global-search", q], queryFn: () => globalSearch(q), enabled: q.length >= 2 })
  const recent = useQuery({ queryKey: ["recent-animals"], queryFn: recentAnimals, enabled: open && q.length < 2, staleTime: 30_000 })
  const showRecent = q.length < 2
  const data = showRecent
    ? (recent.data ?? []).map((r) => ({
        kind: "animal" as const,
        id: r.animal.id,
        title: r.animal.name,
        subtitle: `${r.animal.kennelCode} · ${r.speciesName}`,
        href: `/animals/${r.animal.id}`,
      }))
    : (search.data ?? [])
  const isFetching = showRecent ? recent.isFetching : search.isFetching
  const panelOpen = open && (q.length >= 2 || data.length > 0)

  const go = (href: string) => {
    setOpen(false)
    setValue("")
    inputRef.current?.blur()
    router.push(href)
  }

  return (
    <Popover
      open={panelOpen}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setActive(0)
      }}
    >
      <PopoverAnchor asChild>
        <div className={cn("relative w-full", compact ? "max-w-none" : "max-w-[400px]", className)}>
          <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setActive(0)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault()
                setActive((i) => Math.min(i + 1, data.length - 1))
              } else if (e.key === "ArrowUp") {
                e.preventDefault()
                setActive((i) => Math.max(i - 1, 0))
              } else if (e.key === "Enter" && data[active]) {
                e.preventDefault()
                go(data[active].href)
              } else if (e.key === "Escape") {
                setOpen(false)
                inputRef.current?.blur()
              }
            }}
            placeholder="Search animals, cases…"
            aria-label="Search kennel code, name, microchip or case number"
            role="combobox"
            data-shortcut="/"
            aria-expanded={panelOpen}
            aria-controls="global-search-results"
            className="h-12 w-full rounded-full border border-border-strong bg-card pr-12 pl-11 text-[15px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-foreground/30 focus-visible:ring-3 focus-visible:ring-link/15"
          />
          {!compact ? (
            <kbd className="pointer-events-none absolute top-1/2 right-4 hidden h-6 min-w-6 -translate-y-1/2 items-center justify-center rounded-md bg-muted px-1.5 text-xs text-muted-foreground sm:inline-flex">
              /
            </kbd>
          ) : null}
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] min-w-[300px] rounded-2xl p-1.5"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div id="global-search-results" role="listbox">
          {showRecent && data.length > 0 ? (
            <p className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">Recently viewed</p>
          ) : null}
          {isFetching && data.length === 0 ? (
            <p className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Searching…
            </p>
          ) : data.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">No animals or cases match “{q}”.</p>
          ) : (
            data.map((r, i) => (
              <button
                key={`${r.kind}-${r.id}`}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(r.href)}
                className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left", i === active && "bg-muted")}
              >
                {showRecent ? (
                  <Clock3 className="size-4 text-muted-foreground" />
                ) : r.kind === "animal" ? (
                  <PawPrint className="size-4 text-foreground" />
                ) : (
                  <FolderOpen className="size-4 text-link" />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{r.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{r.subtitle}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

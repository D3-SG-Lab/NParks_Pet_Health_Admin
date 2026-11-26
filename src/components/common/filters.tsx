"use client"

import type { ReactNode } from "react"
import { Search, X } from "lucide-react"

import { cn } from "@/lib/utils"

export interface ChipOption<T extends string> {
  value: T
  label: string
  count?: number
}

/**
 * Pill tabs (design "One filter row: pills + search"): selected = ink pill,
 * others plain text; counts sit beside the label.
 */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  className,
  ariaLabel,
}: {
  options: ChipOption<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
  ariaLabel?: string
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("thin-scroll flex items-center gap-1 overflow-x-auto", className)}>
      {options.map((o) => {
        const selected = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[15px] font-medium whitespace-nowrap transition-colors focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
              selected ? "bg-primary font-semibold text-primary-foreground" : "text-foreground/75 hover:bg-card hover:text-foreground"
            )}
          >
            {o.label}
            {o.count !== undefined ? (
              <span className={cn("text-[14px] font-medium tabular-nums", selected ? "text-white/70" : "text-muted-foreground")}>
                {o.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

/** Pill search field with leading icon, clear button and optional "/" hint. */
export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
  ariaLabel,
  autoFocus,
  shortcut,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  className?: string
  ariaLabel?: string
  autoFocus?: boolean
  /** Shows the "/" key hint (the global shortcut focuses this field). */
  shortcut?: boolean
}) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        data-shortcut={shortcut ? "/" : undefined}
        className="h-12 w-full rounded-full border border-border-strong bg-card pr-11 pl-11 text-[15px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-foreground/30 focus-visible:ring-3 focus-visible:ring-link/15 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          className="absolute top-1/2 right-3 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Clear search"
        >
          <X className="size-4" />
        </button>
      ) : shortcut ? (
        <kbd className="pointer-events-none absolute top-1/2 right-4 inline-flex h-6 min-w-6 -translate-y-1/2 items-center justify-center rounded-md bg-muted px-1.5 font-sans text-xs text-muted-foreground">
          /
        </kbd>
      ) : null}
    </div>
  )
}

/** Segmented control ("Dog | Cat | Other", "AM | PM", "1× | 2× daily | 3×"): grey track, ink selected pill. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  ariaLabel,
  size = "default",
}: {
  options: { value: T; label: ReactNode; disabled?: boolean }[]
  value: T
  onChange: (value: T) => void
  className?: string
  ariaLabel?: string
  size?: "default" | "sm"
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("inline-flex rounded-full bg-muted p-1", className)}>
      {options.map((o) => {
        const selected = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex-1 rounded-full px-4 text-[15px] font-medium whitespace-nowrap transition-colors focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none disabled:opacity-50",
              size === "sm" ? "h-8 px-3 text-sm" : "h-10",
              selected ? "bg-primary font-semibold text-primary-foreground" : "text-foreground/70 hover:text-foreground"
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Page tabs — same pill treatment as the filter row. */
export function PageTabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { value: T; label: string; count?: number }[]
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div role="tablist" className={cn("thin-scroll flex items-center gap-1 overflow-x-auto", className)}>
      {tabs.map((t) => {
        const selected = t.value === value
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(t.value)}
            className={cn(
              "inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[15px] font-medium whitespace-nowrap transition-colors focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
              selected ? "bg-primary font-semibold text-primary-foreground" : "text-foreground/75 hover:bg-card hover:text-foreground"
            )}
          >
            {t.label}
            {t.count !== undefined ? (
              <span className={cn("text-[14px] font-medium tabular-nums", selected ? "text-white/70" : "text-muted-foreground")}>
                {t.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

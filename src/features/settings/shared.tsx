"use client"

import Link from "next/link"
import { Fragment, useRef, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { MoreHorizontal, type LucideIcon } from "lucide-react"
import type { FieldValues, Path, UseFormReturn } from "react-hook-form"
import { toast } from "sonner"

import { MockDataBanner } from "@/components/common/api-banners"
import { PageHeader } from "@/components/common/page-header"
import { RequirePermission } from "@/components/layout/require-permission"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { parseCsv, readFileText } from "@/lib/csv"
import { errorMessage, isApiError } from "@/lib/errors"
import { cn } from "@/lib/utils"

/**
 * Maps a service ApiError onto a react-hook-form field when `error.field`
 * matches a form field; otherwise returns the message for a FormError banner.
 */
export function applyApiError<T extends FieldValues>(form: UseFormReturn<T>, error: unknown, fields: readonly string[]): string | null {
  if (isApiError(error) && error.field && fields.includes(error.field)) {
    form.setError(error.field as Path<T>, { type: "server", message: error.message })
    return null
  }
  return errorMessage(error)
}

/** Settings sub-page frame: admin gate, "← Settings" back pill, eyebrow, title, one ink action. */
export function SettingsPage({
  title,
  eyebrow,
  actions,
  mock,
  children,
}: {
  title: string
  eyebrow: ReactNode
  actions?: ReactNode
  /** API mode: name of the data that has no endpoint (shows the demo-data banner). */
  mock?: string
  children: ReactNode
}) {
  return (
    <RequirePermission permission="admin" page="Settings">
      <div className="space-y-7">
        <PageHeader back={{ href: "/settings", label: "Settings" }} eyebrow={<>Settings · {eyebrow}</>} title={title} actions={actions} />
        {mock ? <MockDataBanner what={mock} /> : null}
        {children}
      </div>
    </RequirePermission>
  )
}

/** Create form in a centred modal (design p.21 "Modal · create"). */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  onSubmit,
  wide,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer: ReactNode
  onSubmit: () => void
  wide?: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("max-h-[92vh] gap-0 overflow-hidden p-0 sm:p-0", wide ? "sm:max-w-2xl" : "sm:max-w-[480px]")}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onSubmit()
          }}
          className="flex max-h-[92vh] flex-col"
        >
          <DialogHeader className="gap-1 px-6 pt-6 pr-14 pb-2 text-left">
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <div className="thin-scroll flex-1 space-y-4 overflow-y-auto px-6 py-4">{children}</div>
          <DialogFooter className="px-6 pt-2 pb-6">{footer}</DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Open state for a drawer/dialog that is mounted only while in use: `close()`
 * plays the exit animation, then unmounts it via `onClosed`.
 */
export function useClosable(onClosed: () => void): [boolean, () => void] {
  const [open, setOpen] = useState(true)
  const close = () => {
    setOpen(false)
    setTimeout(onClosed, 180)
  }
  return [open, close]
}

/** Edit form in the floating right drawer (design p.21 "Drawer · edit"). */
export function FormDrawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer: ReactNode
  onSubmit?: () => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-0 overflow-hidden p-0">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onSubmit?.()
          }}
          className="flex h-full min-h-0 flex-col"
        >
          <SheetHeader className="px-6 pt-6 pr-14 pb-2">
            <SheetTitle>{title}</SheetTitle>
            {description ? (
              <SheetDescription>{description}</SheetDescription>
            ) : (
              <SheetDescription className="sr-only">Edit</SheetDescription>
            )}
          </SheetHeader>
          <div className="thin-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">{children}</div>
          <div className="flex flex-wrap justify-end gap-2 px-6 pt-2 pb-6">{footer}</div>
        </form>
      </SheetContent>
    </Sheet>
  )
}

export interface MenuAction {
  label: string
  icon: LucideIcon
  onSelect?: () => void
  href?: string
  /** Destructive items go last, after a divider, in red (design p.22). */
  destructive?: boolean
  disabled?: boolean
}

/**
 * "⋯" menu (design p.22): most-used first, icon + verb, destructive last after a
 * divider in red, "…" when a confirm follows, max 5 items.
 */
export function ActionMenu({
  label,
  items,
  variant = "row",
}: {
  /** Accessible name of the trigger ("Actions for KC2-1"). */
  label: string
  items: (MenuAction | null | false | undefined)[]
  variant?: "row" | "page"
}) {
  const list = items.filter((i): i is MenuAction => Boolean(i))
  const normal = list.filter((i) => !i.destructive)
  const destructive = list.filter((i) => i.destructive)
  if (list.length === 0) return null
  const render = (i: MenuAction) =>
    i.href ? (
      <DropdownMenuItem key={i.label} asChild disabled={i.disabled}>
        <Link href={i.href}>
          <i.icon aria-hidden />
          {i.label}
        </Link>
      </DropdownMenuItem>
    ) : (
      <DropdownMenuItem
        key={i.label}
        variant={i.destructive ? "destructive" : "default"}
        disabled={i.disabled}
        onSelect={() => i.onSelect?.()}
      >
        <i.icon aria-hidden />
        {i.label}
      </DropdownMenuItem>
    )
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant={variant === "page" ? "outline" : "ghost"}
          size={variant === "page" ? "icon" : "icon-sm"}
          aria-label={label}
          className={variant === "row" ? "text-foreground/70 hover:text-foreground" : undefined}
        >
          <MoreHorizontal className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {normal.map(render)}
        {destructive.length ? (
          <Fragment>
            {normal.length ? <DropdownMenuSeparator /> : null}
            {destructive.map(render)}
          </Fragment>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Multi-select pill group ("Dog | Cat | Other" species allowed, kennel types). */
export function TogglePills({
  id,
  options,
  value,
  onChange,
  ariaLabel,
  invalid,
}: {
  id?: string
  options: { value: string; label: string }[]
  value: string[]
  onChange: (value: string[]) => void
  ariaLabel: string
  invalid?: boolean
}) {
  return (
    <div
      id={id}
      role="group"
      aria-label={ariaLabel}
      className={cn("inline-flex max-w-full flex-wrap gap-1 rounded-3xl bg-muted p-1", invalid && "ring-1 ring-destructive")}
    >
      {options.map((o) => {
        const on = value.includes(o.value)
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
            className={cn(
              "h-9 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
              on ? "bg-primary font-semibold text-primary-foreground" : "text-foreground/70 hover:text-foreground"
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Soft note: blue "i" info (default) or amber "!" warning. */
export function Note({ children, tone = "info", className }: { children: ReactNode; tone?: "info" | "warning"; className?: string }) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-2xl px-5 py-3.5 text-sm",
        tone === "info" ? "bg-info-soft text-info" : "bg-warning-soft text-warning",
        className
      )}
    >
      <span className="w-2 shrink-0 text-center font-bold" aria-hidden>
        {tone === "info" ? "i" : "!"}
      </span>
      <span>{children}</span>
    </div>
  )
}

interface ImportResult {
  created: number
  updated: number
  errors: string[]
}

/**
 * CSV import for the page "⋯" menu: `pick()` opens the file chooser; the
 * returned element holds the hidden input and the row-errors dialog.
 */
export function useCsvImport(onImport: (rows: string[][]) => Promise<ImportResult>) {
  const inputRef = useRef<HTMLInputElement>(null)
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      const rows = parseCsv(await readFileText(file))
      if (rows.length === 0) throw new Error("The file is empty.")
      const r = await onImport(rows)
      await qc.invalidateQueries()
      if (r.errors.length) setResult(r)
      else toast.success(`Imported ${r.created + r.updated} rows · ${r.created} new, ${r.updated} updated`)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  const element = (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      <Dialog open={result !== null} onOpenChange={(o) => !o && setResult(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Import finished with errors</DialogTitle>
            <DialogDescription>
              {result
                ? `${result.created} new and ${result.updated} updated rows were saved. ${result.errors.length} row${result.errors.length === 1 ? "" : "s"} could not be imported:`
                : null}
            </DialogDescription>
          </DialogHeader>
          <ul className="thin-scroll max-h-60 space-y-1.5 overflow-y-auto rounded-xl bg-destructive-tile p-3 text-sm text-destructive">
            {result?.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          <DialogFooter>
            <Button onClick={() => setResult(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )

  return { pick: () => inputRef.current?.click(), busy, element }
}

"use client"

import type { ReactNode } from "react"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  /** Extra body (e.g. a reason field). */
  children?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
  icon?: ReactNode
  loading?: boolean
  confirmDisabled?: boolean
  onConfirm: () => void
}

/** Confirmation dialog — modelled on "Close case C-0142?" (p.17). */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive,
  icon,
  loading,
  confirmDisabled,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !loading && onOpenChange(o)}>
      <AlertDialogContent className="gap-5 rounded-3xl p-7 sm:max-w-[520px]">
        <AlertDialogHeader className="items-start gap-0 space-y-0 text-left">
          {icon ? (
            <span
              className={cn(
                "mb-5 inline-flex size-12 shrink-0 items-center justify-center rounded-2xl [&_svg]:size-5",
                destructive ? "bg-destructive-soft text-destructive" : "bg-muted text-foreground"
              )}
            >
              {icon}
            </span>
          ) : null}
          <AlertDialogTitle className="text-[22px] leading-7 font-bold tracking-[-0.01em]">{title}</AlertDialogTitle>
          {description ? (
            <AlertDialogDescription className="mt-1.5 text-[15px] text-muted-foreground">{description}</AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter className="grid grid-cols-2 gap-3 sm:grid-cols-2">
          <AlertDialogCancel asChild>
            <Button variant="outline" disabled={loading} className="w-full">
              {cancelLabel}
            </Button>
          </AlertDialogCancel>
          <Button
            variant={destructive ? "destructive" : "default"}
            loading={loading}
            disabled={confirmDisabled}
            onClick={onConfirm}
            className="w-full"
          >
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

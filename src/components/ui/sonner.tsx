"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { Check, Info, Loader2Icon } from "lucide-react"

/** Coloured icon disc on the ink toast ("✓", "!", "i"). */
function Disc({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white ${className}`}>
      {children}
    </span>
  )
}

/**
 * Feedback toasts (design "Feedback · toasts and empty state"): ink pill, coloured
 * icon disc, white text, optional pill action ("Undo", "Reload", "Refresh").
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="dark"
      position="bottom-center"
      className="toaster group"
      icons={{
        success: (
          <Disc className="bg-success">
            <Check className="size-3.5" strokeWidth={3} />
          </Disc>
        ),
        info: (
          <Disc className="bg-link">
            <Info className="size-3.5" strokeWidth={3} />
          </Disc>
        ),
        warning: <Disc className="bg-[#f0a42b]">!</Disc>,
        error: <Disc className="bg-destructive">!</Disc>,
        loading: <Loader2Icon className="size-5 animate-spin" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-fit max-w-[min(92vw,520px)] items-center gap-3 rounded-full bg-primary py-2.5 pr-2.5 pl-4 font-sans text-[15px] font-medium text-white shadow-[var(--shadow-raised)]",
          title: "leading-snug",
          description: "text-[13px] font-normal text-white/70",
          success: "",
          error: "",
          warning: "",
          info: "",
          default: "",
          actionButton: "ml-2 shrink-0 rounded-full bg-white/12 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20",
          cancelButton: "shrink-0 rounded-full px-3 py-2 text-sm text-white/70",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }

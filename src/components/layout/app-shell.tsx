"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Menu } from "lucide-react"

import { PanelSkeleton } from "@/components/common/states"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { useCurrentUser } from "@/hooks/use-session"
import { getDb, reloadFromStorage, STORAGE_KEY } from "@/lib/mock/db"
import { signOut } from "@/services/auth"

import { BRAND, BrandMark, SidebarFull, SidebarRail } from "./sidebar"

const WARN_BEFORE_MS = 2 * 60_000

/** Idle timeout: "Session expires in 2 minutes · Stay signed in" toast before signing out. */
function useIdleTimeout(onExpire: () => void) {
  const last = useRef(0)
  const [remaining, setRemaining] = useState<number | null>(null)

  const touch = useCallback(() => {
    last.current = Date.now()
    setRemaining(null)
  }, [])

  useEffect(() => {
    const idleMs = getDb().settings.sessionIdleMinutes * 60_000
    last.current = Date.now()
    const events = ["pointerdown", "keydown", "scroll"] as const
    const onActivity = () => {
      // Activity only resets the timer while no warning is shown — the user must click "Stay signed in".
      if (Date.now() - last.current < idleMs - WARN_BEFORE_MS) last.current = Date.now()
    }
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }))
    const id = setInterval(() => {
      const left = idleMs - (Date.now() - last.current)
      if (left <= 0) onExpire()
      else setRemaining(left <= WARN_BEFORE_MS ? left : null)
    }, 5_000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity))
      clearInterval(id)
    }
  }, [onExpire])

  return { remaining, touch }
}

/** "3 new records since you opened this page · Refresh" — changes made in another tab. */
function useCrossTabChanges() {
  const [pending, setPending] = useState(0)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return
      const before = getDb().audit.length
      if (reloadFromStorage()) setPending((p) => p + Math.max(1, getDb().audit.length - before))
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [])
  return { pending, clear: () => setPending(0) }
}

/** "/" focuses the page's search field (Today: "Search animals, cases…"). */
function useSlashShortcut() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.key !== "/" || e.metaKey || e.ctrlKey || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)
        return
      const field = document.querySelector<HTMLInputElement>('input[data-shortcut="/"]')
      if (field) {
        e.preventDefault()
        field.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const qc = useQueryClient()
  const { user, ready } = useCurrentUser()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (ready && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`)
  }, [ready, user, router, pathname])

  const expire = useCallback(async () => {
    await signOut("idle")
    router.replace("/login?expired=1")
  }, [router])
  const idle = useIdleTimeout(expire)
  const changes = useCrossTabChanges()
  useSlashShortcut()

  const idleMinutes = idle.remaining === null ? null : Math.max(1, Math.ceil(idle.remaining / 60_000))
  useEffect(() => {
    if (idleMinutes === null) return void toast.dismiss("idle")
    toast.warning(`Session expires in ${idleMinutes} minute${idleMinutes === 1 ? "" : "s"}`, {
      id: "idle",
      duration: Infinity,
      action: { label: "Stay signed in", onClick: idle.touch },
    })
  }, [idleMinutes, idle.touch])

  const { pending, clear } = changes
  useEffect(() => {
    if (pending === 0) return
    toast.info(`${pending} new record${pending === 1 ? "" : "s"} since you opened this page`, {
      id: "cross-tab",
      duration: Infinity,
      action: {
        label: "Refresh",
        onClick: () => {
          clear()
          void qc.invalidateQueries()
        },
      },
    })
  }, [pending, clear, qc])

  if (!ready || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <PanelSkeleton className="w-80" />
      </div>
    )
  }

  return (
    <div className="flex min-h-screen bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-card focus:px-4 focus:py-2 focus:shadow-lg"
      >
        Skip to content
      </a>
      {/* Tablet: icon rail. Desktop: floating white sidebar card. */}
      <aside className="no-print hidden w-[100px] shrink-0 p-3 md:block xl:hidden">
        <div className="sticky top-3 h-[calc(100vh-1.5rem)] overflow-y-auto rounded-3xl bg-sidebar shadow-[var(--shadow-card)]">
          <SidebarRail />
        </div>
      </aside>
      <aside className="no-print hidden w-[300px] shrink-0 p-4 pr-0 xl:block">
        <div className="thin-scroll sticky top-4 h-[calc(100vh-2rem)] overflow-y-auto rounded-3xl bg-sidebar shadow-[var(--shadow-card)]">
          <SidebarFull />
        </div>
      </aside>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-[300px] max-w-[85vw] border-0 bg-sidebar p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarFull onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phones: compact bar with the menu button (the sidebar opens as a drawer). */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 bg-background/90 px-4 backdrop-blur md:hidden">
          <Button variant="outline" size="icon-sm" onClick={() => setMenuOpen(true)} aria-label="Open navigation">
            <Menu className="size-[18px]" />
          </Button>
          <BrandMark className="size-8 rounded-[10px]" />
          <span className="text-base font-bold">{BRAND}</span>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1320px] flex-1 px-4 pt-4 pb-10 sm:px-6 md:pt-7 lg:px-10 xl:pt-9">
          {children}
        </main>
      </div>
    </div>
  )
}

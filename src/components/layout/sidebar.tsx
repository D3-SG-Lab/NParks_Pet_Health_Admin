"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { Lock, ShieldPlus } from "lucide-react"

import { CountPill } from "@/components/common/status-chip"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { ADMIN_NAV, MAIN_NAV, type NavItem } from "@/config/navigation"
import { roleHas } from "@/config/rbac"
import { useCurrentUser } from "@/hooks/use-session"
import { cn } from "@/lib/utils"
import { getNavCounts } from "@/services/dashboard"

import { UserCard } from "./user-card"

export function useNavCounts() {
  return useQuery({ queryKey: ["nav-counts"], queryFn: getNavCounts, refetchInterval: 60_000 })
}

function isActive(pathname: string, item: NavItem) {
  return [item.href, ...(item.match ?? [])].some((href) => pathname === href || pathname.startsWith(`${href}/`))
}

/** Ink rounded square with the shield mark ("AQC Health"). */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground", className)}
    >
      <ShieldPlus className="size-5" aria-hidden />
    </span>
  )
}

export const BRAND = "AQC Health"

function Badge({
  item,
  counts,
  rail,
  active,
}: {
  item: NavItem
  counts?: { cases: number; review: number }
  rail?: boolean
  active?: boolean
}) {
  if (!item.badge || !counts) return null
  const value = counts[item.badge]
  if (!value) return null
  const warning = item.badge === "review"
  if (rail) {
    return (
      <span
        className={cn(
          "absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold",
          warning ? "bg-warning-soft text-warning" : "bg-muted text-foreground"
        )}
      >
        {value}
      </span>
    )
  }
  return <CountPill tone={active ? "inverse" : warning ? "warning" : "muted"}>{value}</CountPill>
}

/** True when the signed-in role may open the item (entries stay visible; pages show access denied). */
function useCanOpen() {
  const { user } = useCurrentUser()
  return (item: NavItem) => !item.permission || Boolean(user && roleHas(user.role, item.permission))
}

/** Full sidebar (≥ xl, and inside the phone drawer): brand, main nav, Admin, user card. */
export function SidebarFull({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname()
  const canOpen = useCanOpen()
  const { data: counts } = useNavCounts()

  const link = (item: NavItem) => {
    const active = isActive(pathname, item)
    const Icon = item.icon
    const locked = !canOpen(item)
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group relative flex h-12 items-center gap-3.5 rounded-[14px] px-4 text-base transition-colors focus-visible:ring-3 focus-visible:ring-sidebar-ring/40 focus-visible:outline-none",
          active
            ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
            : "font-medium text-sidebar-foreground hover:bg-sidebar-hover"
        )}
      >
        <Icon className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
        <span className={cn("flex-1 truncate", locked && "opacity-60")}>{item.label}</span>
        {locked ? <Lock className="size-3.5 text-sidebar-muted" aria-label="No access for your role" /> : null}
        <Badge item={item} counts={counts} active={active} />
      </Link>
    )
  }

  return (
    <div className="flex h-full flex-col bg-sidebar px-4 py-5 text-sidebar-foreground">
      <Link
        href="/operations"
        onClick={onNavigate}
        className="mb-5 flex items-center gap-3 rounded-xl px-2 focus-visible:ring-3 focus-visible:ring-sidebar-ring/40 focus-visible:outline-none"
      >
        <BrandMark />
        <span className="truncate text-[17px] font-bold tracking-[-0.01em] text-foreground">{BRAND}</span>
      </Link>
      <nav aria-label="Main" className="flex flex-col gap-1">
        {MAIN_NAV.map(link)}
      </nav>
      <p className="mt-6 mb-2 px-4 text-[13px] font-medium text-sidebar-muted">Admin</p>
      <nav aria-label="Admin" className="flex flex-col gap-1">
        {ADMIN_NAV.map(link)}
      </nav>
      <UserCard className="mt-5" onNavigate={onNavigate} />
    </div>
  )
}

/** Collapsed icon rail (tablets, md → xl). */
export function SidebarRail() {
  const pathname = usePathname()
  const canOpen = useCanOpen()
  const { data: counts } = useNavCounts()

  const link = (item: NavItem) => {
    const active = isActive(pathname, item)
    const Icon = item.icon
    const locked = !canOpen(item)
    return (
      <Tooltip key={item.href}>
        <TooltipTrigger asChild>
          <Link
            href={item.href}
            aria-label={item.label}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative mx-auto flex size-12 items-center justify-center rounded-[14px] transition-colors focus-visible:ring-3 focus-visible:ring-sidebar-ring/40 focus-visible:outline-none",
              active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-hover"
            )}
          >
            <Icon className={cn("size-5", locked && "opacity-50")} strokeWidth={1.75} aria-hidden />
            {locked ? <Lock className="absolute right-2 bottom-2 size-2.5 text-sidebar-muted" aria-hidden /> : null}
            <Badge item={item} counts={counts} rail />
          </Link>
        </TooltipTrigger>
        <TooltipContent side="right">{locked ? `${item.label} · no access for your role` : item.label}</TooltipContent>
      </Tooltip>
    )
  }

  return (
    <div className="flex h-full flex-col items-center gap-1 bg-sidebar px-2 py-5">
      <Link href="/operations" aria-label={BRAND} className="mb-4">
        <BrandMark />
      </Link>
      <nav aria-label="Main" className="flex w-full flex-col gap-1">
        {MAIN_NAV.map(link)}
      </nav>
      <div className="my-3 w-8 border-t border-sidebar-border" />
      <nav aria-label="Admin" className="flex w-full flex-col gap-1">
        {ADMIN_NAV.map(link)}
      </nav>
      <UserCard rail className="mt-4" />
    </div>
  )
}

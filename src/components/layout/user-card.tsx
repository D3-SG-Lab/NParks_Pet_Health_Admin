"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Bell, CheckCheck, LogOut, RotateCcw, UserRound } from "lucide-react"

import { UserAvatar } from "@/components/common/avatars"
import { ConfirmDialog } from "@/components/common/confirm-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ROLE_TITLE } from "@/config/rbac"
import { useCurrentUser, useUser } from "@/hooks/use-session"
import { fmtRelative } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { cn } from "@/lib/utils"
import { resetDemoData, signOut } from "@/services/auth"
import { listMyNotifications, markAllNotificationsRead, markNotificationRead } from "@/services/notifications"

export function Notifications({ className }: { className?: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const { data } = useQuery({ queryKey: ["notifications"], queryFn: listMyNotifications, refetchInterval: 60_000 })
  const markAll = useServiceMutation(markAllNotificationsRead)
  const markOne = useServiceMutation(markNotificationRead)
  const unread = data?.unread ?? 0
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-foreground/80 hover:bg-card hover:text-foreground focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
            className
          )}
          aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
        >
          <Bell className="size-[18px]" strokeWidth={1.75} />
          {unread ? <span className="absolute top-1.5 right-2 size-2 rounded-full bg-destructive ring-2 ring-muted" aria-hidden /> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" side="right" className="w-[min(92vw,380px)] rounded-2xl p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
          <Button variant="ghost" size="xs" disabled={!unread} onClick={() => markAll.mutate()}>
            <CheckCheck /> Mark all read
          </Button>
        </div>
        <div className="thin-scroll max-h-[420px] overflow-y-auto">
          {!data || data.items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">You’re all caught up.</p>
          ) : (
            data.items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (!n.read) markOne.mutate(n.id)
                  setOpen(false)
                  if (n.href) router.push(n.href)
                }}
                className={cn(
                  "flex w-full gap-3 border-b border-border px-4 py-3 text-left last:border-b-0 hover:bg-subtle",
                  !n.read && "bg-selected"
                )}
              >
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-link")} aria-hidden />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">{n.title}</span>
                  <span className="mt-0.5 line-clamp-2 block text-[13px] text-muted-foreground">{n.body}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{fmtRelative(n.at)}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function AccountMenu({ rail, onNavigate }: { rail?: boolean; onNavigate?: () => void }) {
  const user = useUser()
  const router = useRouter()
  const [confirmReset, setConfirmReset] = useState(false)
  const reset = useServiceMutation(resetDemoData, {
    success: "Demo data restored",
    onSuccess: async () => {
      setConfirmReset(false)
      await signOut()
      router.replace("/login")
    },
  })
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={cn(
              "flex min-w-0 items-center gap-3 rounded-xl text-left focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none",
              rail ? "p-0" : "flex-1"
            )}
            aria-label={`Account menu · ${user.name}`}
          >
            <UserAvatar name={user.name} role={user.role} size="md" inverse />
            {rail ? null : (
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold text-foreground">{user.name}</span>
                <span className="block truncate text-[13px] text-muted-foreground">{ROLE_TITLE[user.role]}</span>
              </span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side={rail ? "right" : "top"} className="w-64">
          <DropdownMenuLabel className="font-normal">
            <span className="block text-sm font-semibold">{user.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/login?switch=1" onClick={onNavigate}>
              <UserRound /> Switch demo account
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setConfirmReset(true)}>
            <RotateCcw /> Reset demo data
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={async () => {
              await signOut()
              router.replace("/login")
            }}
          >
            <LogOut /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset demo data?"
        description="All changes made in this browser — new records, edits and audit events — are discarded and the original demo data set is restored. You will be signed out."
        confirmLabel="Reset data"
        destructive
        icon={<RotateCcw className="size-5" />}
        loading={reset.isPending}
        onConfirm={() => reset.mutate()}
      />
    </>
  )
}

/**
 * Sidebar user card ("JT · J. Tan · AVS Officer"): opens the account menu
 * (switch account, reset demo data, sign out); the bell lists notifications.
 */
export function UserCard({ className, rail, onNavigate }: { className?: string; rail?: boolean; onNavigate?: () => void }) {
  const { user } = useCurrentUser()
  if (!user) return null
  if (rail)
    return (
      <div className={cn("flex flex-col items-center gap-2", className)}>
        <Notifications />
        <AccountMenu rail />
      </div>
    )
  return (
    <div className={cn("flex items-center gap-2 rounded-2xl bg-muted p-3", className)}>
      <AccountMenu onNavigate={onNavigate} />
      <Notifications />
    </div>
  )
}

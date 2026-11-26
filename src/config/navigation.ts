import { ClipboardCheck, Folder, House, Inbox, PawPrint, Pill, Settings, Shield, Users, type LucideIcon } from "lucide-react"

import type { Permission } from "@/types/domain"

export interface NavItem {
  href: string
  label: string
  /** Short label for the collapsed rail on tablets. */
  short: string
  icon: LucideIcon
  badge?: "cases" | "review"
  /** Permission needed to open the page (nav entry may still be visible). */
  permission?: Permission
  /** Other routes that highlight this item. */
  match?: string[]
}

export const MAIN_NAV: NavItem[] = [
  { href: "/operations", label: "Today", short: "Today", icon: House },
  { href: "/animals", label: "Animals", short: "Animals", icon: PawPrint },
  { href: "/cases", label: "Cases", short: "Cases", icon: Folder, badge: "cases" },
  { href: "/review", label: "Review", short: "Review", icon: Inbox, badge: "review" },
  { href: "/inspections", label: "Inspections", short: "Checks", icon: ClipboardCheck },
  { href: "/medication", label: "Medication", short: "Meds", icon: Pill },
]

export const ADMIN_NAV: NavItem[] = [
  { href: "/audit", label: "Audit log", short: "Audit", icon: Shield, permission: "audit" },
  { href: "/users", label: "Users & roles", short: "Users", icon: Users, permission: "admin" },
  { href: "/settings", label: "Settings", short: "Settings", icon: Settings, permission: "admin", match: ["/master-data"] },
]

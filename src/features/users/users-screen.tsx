"use client"

import { useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { CircleCheck, CircleX, KeyRound, Mail, MoreHorizontal, Pencil, Plus, SlidersHorizontal, Trash2, UserX } from "lucide-react"

import { ApiNotices } from "@/components/common/api-banners"
import { UserAvatar } from "@/components/common/avatars"
import { ConfirmDialog } from "@/components/common/confirm-dialog"
import { FilterChips, SearchInput } from "@/components/common/filters"
import { PageHeader } from "@/components/common/page-header"
import { EmptyState, QueryError } from "@/components/common/states"
import { CountPill, StatusChip, StatusDot } from "@/components/common/status-chip"
import { Panel } from "@/components/common/surfaces"
import { Field } from "@/components/forms/field"
import { RequirePermission } from "@/components/layout/require-permission"
import {
  Pagination,
  rangeLabel,
  SortTh,
  Table,
  TableFooter,
  TableMessageRow,
  TableScroll,
  TableSkeletonRows,
  Td,
  Th,
  THead,
  Tr,
} from "@/components/tables/data-table"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ROLE_LABEL, ROLES } from "@/config/rbac"
import { useDebounced } from "@/hooks/use-debounced"
import { useUser } from "@/hooks/use-session"
import { fmtShortDateTime } from "@/lib/format"
import { useServiceMutation } from "@/lib/query"
import { cn } from "@/lib/utils"
import { isApiMode } from "@/services/api/config"
import { deleteUser, listUsers, resendInvitation, scopeLabel, setUserStatus, type UserQuery } from "@/services/users"
import type { IdentityProvider, Role, User } from "@/types/domain"

import { PermissionMatrixDialog } from "./permission-matrix"
import { UserDrawer } from "./user-drawer"

type SortKey = "name" | "lastLogin" | "role"

export function UsersScreen() {
  return (
    <RequirePermission permission="admin" page="Users & roles">
      <UsersAndRoles />
    </RequirePermission>
  )
}

function UsersAndRoles() {
  const me = useUser()
  const api = isApiMode()
  const [search, setSearch] = useState("")
  const [role, setRole] = useState<Role | "all">("all")
  const [idp, setIdp] = useState<IdentityProvider | "all">("all")
  const [status, setStatus] = useState<"active" | "disabled">("active")
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "name", dir: "asc" })
  const [page, setPage] = useState(1)
  const [drawer, setDrawer] = useState<{ open: boolean; user: User | null; kennels?: boolean }>({ open: false, user: null })
  const [matrixOpen, setMatrixOpen] = useState(false)
  const [confirm, setConfirm] = useState<User | null>(null)
  const [deleting, setDeleting] = useState<User | null>(null)
  const debounced = useDebounced(search)

  const query: UserQuery = { search: debounced, role, idp, status, sort, page }
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ["users", query],
    queryFn: () => listUsers(query),
    placeholderData: keepPreviousData,
  })

  const remove = useServiceMutation((u: User) => deleteUser(u.id), {
    success: (_, u) => `${u.name} deleted`,
    onSettled: () => setDeleting(null),
  })
  const toggle = useServiceMutation((u: User) => setUserStatus(u.id, u.status === "disabled" ? "active" : "disabled"), {
    success: (_, u) => (u.status === "disabled" ? `${u.name} enabled` : `${u.name} disabled · access blocked immediately`),
    onSettled: () => setConfirm(null),
  })
  const resend = useServiceMutation((u: User) => resendInvitation(u.id), { success: (_, u) => `Invitation resent to ${u.email}` })

  const resetPage =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v)
      setPage(1)
    }

  const clearFilters = () => {
    setSearch("")
    setRole("all")
    setIdp("all")
    setPage(1)
  }

  if (error && !data) return <QueryError error={error} onRetry={() => refetch()} title="Couldn’t load users" />

  const disabling = confirm && confirm.status !== "disabled"
  const activeFilters = (role !== "all" ? 1 : 0) + (idp !== "all" ? 1 : 0)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <>
            {data ? `${data.totalAll} user${data.totalAll === 1 ? "" : "s"}` : "Users"} ·{" "}
            <button
              type="button"
              onClick={() => setMatrixOpen(true)}
              className="font-medium text-link hover:underline focus-visible:underline focus-visible:outline-none"
            >
              role permissions
            </button>
          </>
        }
        title="Users & roles"
        actions={
          <Button size="lg" onClick={() => setDrawer({ open: true, user: null })}>
            <Plus /> Add user
          </Button>
        }
      />

      {api ? (
        <ApiNotices
          notices={[
            "The API manages NParks admin accounts only. AQC staff accounts (officers, supervisors, vets, contractors) and auditors have no endpoint, so they aren’t listed and can’t be edited here.",
          ]}
        />
      ) : null}

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <FilterChips
          ariaLabel="User status"
          value={status}
          onChange={resetPage(setStatus)}
          options={[
            { value: "active", label: "Active", count: data?.counts.active },
            { value: "disabled", label: "Disabled", count: data?.counts.disabled },
          ]}
        />
        <div className="flex items-center gap-2 md:w-[440px]">
          <SearchInput className="min-w-0 flex-1" value={search} onChange={resetPage(setSearch)} placeholder="Name or email" />
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="relative size-12"
                aria-label={`Filter by role or sign-in${activeFilters ? ` · ${activeFilters} active` : ""}`}
              >
                <SlidersHorizontal />
                {activeFilters ? (
                  <CountPill tone="primary" className="absolute -top-1 -right-1 h-5 min-w-5 px-1 text-[11px]">
                    {activeFilters}
                  </CountPill>
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 gap-4 rounded-2xl p-4">
              <Field label="Role" htmlFor="users-role">
                <Select value={role} onValueChange={resetPage((v: string) => setRole(v as Role | "all"))}>
                  <SelectTrigger id="users-role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All roles</SelectItem>
                    {ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Signs in as" htmlFor="users-idp">
                <Select value={idp} onValueChange={resetPage((v: string) => setIdp(v as IdentityProvider | "all"))}>
                  <SelectTrigger id="users-idp" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Officers and contractors</SelectItem>
                    <SelectItem value="officer">Officer</SelectItem>
                    <SelectItem value="contractor">Contractor</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {activeFilters ? (
                <Button variant="outline" size="sm" className="self-start" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : null}
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <Panel className="overflow-hidden">
        <TableScroll>
          <Table className="min-w-[760px]">
            <THead>
              <tr>
                <SortTh label="Name" sortKey="name" sort={sort} onSort={setSort} className="text-left" />
                <SortTh label="Role" sortKey="role" sort={sort} onSort={setSort} className="text-left" />
                <Th className="text-left">Kennel scope</Th>
                <SortTh label="Last login" sortKey="lastLogin" sort={sort} onSort={setSort} className="text-left" />
                <Th align="right">
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </THead>
            <tbody>
              {isPending ? (
                <TableSkeletonRows cols={5} rows={6} />
              ) : data && data.users.length === 0 ? (
                <TableMessageRow cols={5}>
                  <EmptyState
                    icon="search"
                    title={status === "disabled" ? "No disabled users" : "No users match"}
                    description="Try a different name, role or sign-in type."
                    action={
                      <Button variant="outline" size="sm" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    }
                  />
                </TableMessageRow>
              ) : (
                data?.users.map((u) => {
                  const disabled = u.status === "disabled"
                  const self = u.id === me.id
                  return (
                    <Tr key={u.id}>
                      <Td>
                        <div className={cn("flex items-center gap-3", disabled && "opacity-60")}>
                          <UserAvatar name={u.name} />
                          <div className="min-w-0">
                            <p className="font-semibold">
                              {u.name}
                              {self ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span> : null}
                            </p>
                            <p className="truncate text-[13px] text-muted-foreground">{u.email}</p>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <StatusChip tone="primary" className="h-7 px-3 text-[13px]">
                          {ROLE_LABEL[u.role]}
                        </StatusChip>
                      </Td>
                      <Td className={cn(disabled && "text-muted-foreground")}>{scopeLabel(u)}</Td>
                      <Td className="text-muted-foreground tabular-nums">
                        {u.status === "invited" ? (
                          <StatusDot tone="warning" strong={false}>
                            Invited
                          </StatusDot>
                        ) : u.lastLoginAt ? (
                          fmtShortDateTime(u.lastLoginAt)
                        ) : (
                          "Never"
                        )}
                      </Td>
                      <Td align="right">
                        <RowMenu
                          user={u}
                          self={self}
                          api={api}
                          onEdit={() => setDrawer({ open: true, user: u })}
                          onKennels={() => setDrawer({ open: true, user: u, kennels: true })}
                          onResend={() => resend.mutate(u)}
                          onToggle={() => setConfirm(u)}
                          onDelete={() => setDeleting(u)}
                        />
                      </Td>
                    </Tr>
                  )
                })
              )}
            </tbody>
          </Table>
        </TableScroll>
        {data && data.pages > 1 ? (
          <TableFooter className="border-t border-border">
            <span>{rangeLabel(data.page, data.pageSize, data.total, "users")}</span>
            <Pagination page={data.page} pages={data.pages} onPage={setPage} />
          </TableFooter>
        ) : null}
      </Panel>

      <PermissionMatrixDialog open={matrixOpen} onOpenChange={setMatrixOpen} />

      <UserDrawer
        open={drawer.open}
        user={drawer.user}
        focusKennels={drawer.kennels}
        onOpenChange={(open) => setDrawer((d) => ({ ...d, open }))}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name}?`}
        description="The NParks admin account is removed and can no longer sign in."
        confirmLabel="Delete account"
        destructive
        icon={<Trash2 className="size-5" />}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />

      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={disabling ? `Disable ${confirm?.name}?` : `Enable ${confirm?.name}?`}
        description={
          disabling
            ? "Access is blocked immediately — open sessions and API calls are rejected. You can enable the user again later."
            : "The user can sign in again through their identity provider."
        }
        confirmLabel={disabling ? "Disable user" : "Enable user"}
        destructive={Boolean(disabling)}
        icon={disabling ? <UserX className="size-5" /> : <CircleCheck className="size-5" />}
        loading={toggle.isPending}
        onConfirm={() => confirm && toggle.mutate(confirm)}
      />
    </div>
  )
}

/** Row "⋯" menu: most-used first, destructive last after a divider. */
function RowMenu({
  user,
  self,
  api,
  onEdit,
  onKennels,
  onResend,
  onToggle,
  onDelete,
}: {
  user: User
  self: boolean
  api: boolean
  onEdit: () => void
  onKennels: () => void
  onResend: () => void
  onToggle: () => void
  onDelete: () => void
}) {
  const disabled = user.status === "disabled"
  // The API can change an admin's status and delete it, but not edit it or resend invitations.
  const editable = !api
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.name}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {editable ? (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil /> Edit user
          </DropdownMenuItem>
        ) : null}
        {editable && user.status === "invited" ? (
          <DropdownMenuItem onSelect={onResend}>
            <Mail /> Resend invite
          </DropdownMenuItem>
        ) : null}
        {editable && user.role === "contractor" ? (
          <DropdownMenuItem onSelect={onKennels}>
            <KeyRound /> Change kennel access
          </DropdownMenuItem>
        ) : null}
        {editable ? <DropdownMenuSeparator /> : null}
        {disabled ? (
          <DropdownMenuItem onSelect={onToggle}>
            <CircleCheck /> Enable user…
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem variant="destructive" disabled={self} onSelect={onToggle}>
            <CircleX /> {self ? "You can’t disable yourself" : "Disable user…"}
          </DropdownMenuItem>
        )}
        {api ? (
          <DropdownMenuItem variant="destructive" disabled={self} onSelect={onDelete}>
            <Trash2 /> Delete user…
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

"use client"

import { Check } from "lucide-react"

import { Table, TableScroll, Td, Th, THead, Tr } from "@/components/tables/data-table"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { PERMISSION_MATRIX, ROLE_LABEL, ROLES } from "@/config/rbac"

/** Read-only role permission matrix, opened from the "role permissions" link. */
export function PermissionMatrixDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-4 px-0 sm:max-w-[960px] sm:px-0">
        <DialogHeader className="px-6 sm:px-7">
          <DialogTitle className="text-section">Role permissions</DialogTitle>
          <DialogDescription>Enforced by the API on every request. Read-only.</DialogDescription>
        </DialogHeader>
        <PermissionMatrix />
      </DialogContent>
    </Dialog>
  )
}

export function PermissionMatrix() {
  return (
    <TableScroll className="max-h-[70vh]">
      <Table className="min-w-[760px]">
        <THead>
          <tr>
            <Th className="text-left">Permission</Th>
            {ROLES.map((r) => (
              <Th key={r} align="center">
                {ROLE_LABEL[r]}
              </Th>
            ))}
          </tr>
        </THead>
        <tbody>
          {PERMISSION_MATRIX.map((row) => (
            <Tr key={row.permission}>
              <Td className="h-12 font-medium">{row.label}</Td>
              {ROLES.map((r) => {
                const v = row.roles[r]
                return (
                  <Td key={r} align="center" className="h-12">
                    {v ? (
                      <span className="inline-flex items-center gap-1 text-foreground">
                        <Check className="size-4" aria-label="Allowed" />
                        {v === "own" ? <span className="text-sm text-muted-foreground">own kennels</span> : null}
                      </span>
                    ) : (
                      <span className="text-muted-foreground/60" aria-label="Not allowed">
                        —
                      </span>
                    )}
                  </Td>
                )
              })}
            </Tr>
          ))}
        </tbody>
      </Table>
    </TableScroll>
  )
}

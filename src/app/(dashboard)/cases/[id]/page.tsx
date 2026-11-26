import { Suspense } from "react"
import type { Metadata } from "next"

import { PanelSkeleton } from "@/components/common/states"
import { CaseDetailPage } from "@/features/cases/case-detail"

export const metadata: Metadata = { title: "Case" }

export default function CasePage() {
  return (
    <Suspense fallback={<PanelSkeleton lines={8} />}>
      <CaseDetailPage />
    </Suspense>
  )
}

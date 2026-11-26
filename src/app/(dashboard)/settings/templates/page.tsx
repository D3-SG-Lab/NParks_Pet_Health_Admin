import { Suspense } from "react"
import type { Metadata } from "next"

import { PanelSkeleton } from "@/components/common/states"
import { TemplatesPage } from "@/features/settings/templates-page"

export const metadata: Metadata = { title: "Checklist templates · Settings" }

export default function Page() {
  return (
    <Suspense fallback={<PanelSkeleton lines={6} />}>
      <TemplatesPage />
    </Suspense>
  )
}

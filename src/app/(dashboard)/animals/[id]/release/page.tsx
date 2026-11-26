import { Suspense } from "react"
import type { Metadata } from "next"

import { PanelSkeleton } from "@/components/common/states"
import { ReleaseAnimal } from "@/features/animals/release-animal"

export const metadata: Metadata = { title: "Release animal" }

export default function ReleasePage() {
  return (
    <Suspense fallback={<PanelSkeleton lines={8} />}>
      <ReleaseAnimal />
    </Suspense>
  )
}

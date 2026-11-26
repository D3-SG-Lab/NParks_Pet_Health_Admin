import type { Metadata } from "next"

import { SpeciesPage } from "@/features/settings/species-page"

export const metadata: Metadata = { title: "Species · Settings" }

export default function Page() {
  return <SpeciesPage />
}

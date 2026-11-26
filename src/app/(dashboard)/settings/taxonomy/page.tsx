import type { Metadata } from "next"

import { TaxonomyPage } from "@/features/settings/taxonomy-page"

export const metadata: Metadata = { title: "Symptom taxonomy · Settings" }

export default function Page() {
  return <TaxonomyPage />
}

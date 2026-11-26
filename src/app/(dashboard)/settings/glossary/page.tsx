import type { Metadata } from "next"

import { GlossaryPage } from "@/features/settings/glossary-page"

export const metadata: Metadata = { title: "Glossary · Settings" }

export default function Page() {
  return <GlossaryPage />
}

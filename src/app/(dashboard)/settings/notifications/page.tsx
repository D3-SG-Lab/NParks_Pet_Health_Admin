import type { Metadata } from "next"

import { RulesPage } from "@/features/settings/rules-page"

export const metadata: Metadata = { title: "Notification rules · Settings" }

export default function Page() {
  return <RulesPage />
}

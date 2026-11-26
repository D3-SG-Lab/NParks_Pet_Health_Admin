import type { Metadata } from "next"

import { KennelsPage } from "@/features/settings/kennels-page"

export const metadata: Metadata = { title: "Kennels & rooms · Settings" }

export default function Page() {
  return <KennelsPage />
}

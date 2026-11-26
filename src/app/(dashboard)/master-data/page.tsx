import { redirect } from "next/navigation"

/** The old tabbed "Master data" screen moved to Settings: one page per reference-data type. */
const TAB_ROUTE: Record<string, string> = {
  kennels: "/settings/kennels",
  species: "/settings/species",
  templates: "/settings/templates",
  taxonomy: "/settings/taxonomy",
  glossary: "/settings/glossary",
  rules: "/settings/notifications",
}

export default async function MasterDataRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { tab, template } = await searchParams
  const route = (typeof tab === "string" && TAB_ROUTE[tab]) || "/settings"
  const query = route === "/settings/templates" && typeof template === "string" ? `?template=${encodeURIComponent(template)}` : ""
  redirect(`${route}${query}`)
}

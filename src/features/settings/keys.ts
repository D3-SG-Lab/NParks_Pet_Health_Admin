/** Query keys for the settings pages (shared so the hub counts reuse the page caches). */
export const settingsKeys = {
  blocks: ["master", "blocks"] as const,
  kennels: (block: string | null) => ["master", "kennels", block] as const,
  species: ["master", "species"] as const,
  templates: ["master", "templates"] as const,
  taxonomy: ["master", "taxonomy"] as const,
  glossary: (search: string, category: string, page: number) => ["master", "glossary", search, category, page] as const,
  glossaryCount: ["master", "glossary", "count"] as const,
  rules: ["master", "rules"] as const,
}

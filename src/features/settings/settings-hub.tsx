"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { ArrowRight } from "lucide-react"

import { PageHeader } from "@/components/common/page-header"
import { StatusChip } from "@/components/common/status-chip"
import { RequirePermission } from "@/components/layout/require-permission"
import { Skeleton } from "@/components/ui/skeleton"
import { listGlossary, listKennelBlocks, listNotificationRules, listSpecies, listTaxonomy, listTemplates } from "@/services/master-data"

import { settingsKeys } from "./keys"

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function SettingsHub() {
  return (
    <RequirePermission permission="admin" page="Settings">
      <Hub />
    </RequirePermission>
  )
}

function Hub() {
  const blocks = useQuery({ queryKey: settingsKeys.blocks, queryFn: listKennelBlocks })
  const species = useQuery({ queryKey: settingsKeys.species, queryFn: listSpecies })
  const templates = useQuery({ queryKey: settingsKeys.templates, queryFn: listTemplates })
  const taxonomy = useQuery({ queryKey: settingsKeys.taxonomy, queryFn: listTaxonomy })
  const glossary = useQuery({ queryKey: settingsKeys.glossaryCount, queryFn: () => listGlossary({ pageSize: 1 }) })
  const rules = useQuery({ queryKey: settingsKeys.rules, queryFn: listNotificationRules })

  const drafts = templates.data?.filter((t) => t.draft !== null).length ?? 0
  const cards: { href: string; tile: string; title: string; description: string; count: string | null; failed: boolean; badge?: string }[] =
    [
      {
        href: "/settings/kennels",
        tile: "KC",
        title: "Kennels & rooms",
        description: "Blocks, kennels and which species each takes",
        count: blocks.data
          ? plural(
              blocks.data.reduce((n, b) => n + b.kennels, 0),
              "kennel"
            )
          : null,
        failed: blocks.isError,
      },
      {
        href: "/settings/species",
        tile: "Sp",
        title: "Species",
        description: "Options on New arrival and default checklist",
        count: species.data ? plural(species.data.length, "species", "species") : null,
        failed: species.isError,
      },
      {
        href: "/settings/templates",
        tile: "✓",
        title: "Checklist templates",
        description: "AM and PM inspection items per species",
        count: templates.data ? plural(templates.data.length, "template") : null,
        failed: templates.isError,
        badge: drafts ? plural(drafts, "draft") : undefined,
      },
      {
        href: "/settings/taxonomy",
        tile: "Sx",
        title: "Symptom taxonomy",
        description: "Signs the AI can pick out of observations",
        count: taxonomy.data ? plural(taxonomy.data.signs.length, "sign") : null,
        failed: taxonomy.isError,
      },
      {
        href: "/settings/glossary",
        tile: "Aa",
        title: "Glossary",
        description: "Local terms that help the AI read notes",
        count: glossary.data ? plural(glossary.data.totalAll, "term") : null,
        failed: glossary.isError,
      },
      {
        href: "/settings/notifications",
        tile: "!",
        title: "Notification rules",
        description: "Who gets notified, how and when",
        count: rules.data ? `${rules.data.filter((r) => r.enabled).length} of ${rules.data.length} on` : null,
        failed: rules.isError,
      },
    ]

  return (
    <div className="space-y-7">
      <PageHeader eyebrow="Reference data for the mobile app and AI · changes are audited" title="Settings" />
      <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((c) => (
          <li key={c.href}>
            <Link
              href={c.href}
              className="group flex h-full flex-col rounded-2xl bg-card p-6 shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-raised)] focus-visible:ring-3 focus-visible:ring-link/30 focus-visible:outline-none"
            >
              <div className="flex items-start justify-between gap-3">
                <span
                  className="inline-flex size-12 items-center justify-center rounded-xl bg-muted text-[15px] font-bold text-foreground"
                  aria-hidden
                >
                  {c.tile}
                </span>
                {c.badge ? <StatusChip tone="warning">{c.badge}</StatusChip> : null}
              </div>
              <h2 className="mt-5 text-lg font-bold text-foreground">{c.title}</h2>
              <p className="mt-1 text-[15px] text-muted-foreground">{c.description}</p>
              <div className="mt-auto flex items-center justify-between gap-3 pt-5 text-[13px]">
                <div className="text-muted-foreground">{c.count ?? (c.failed ? "Couldn’t load" : <Skeleton className="h-3 w-16" />)}</div>
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-foreground group-hover:underline">
                  Open <ArrowRight className="size-3.5" aria-hidden />
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

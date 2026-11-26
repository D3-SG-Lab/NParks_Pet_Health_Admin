import type { Metadata, Viewport } from "next"
import { IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google"
import type { ReactNode } from "react"

import { Providers } from "@/components/providers"

import "./globals.css"

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
})

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
})

export const metadata: Metadata = {
  title: {
    default: "AQC Health",
    template: "%s · AQC Health",
  },
  description: "Web workbench for AVS officers, vets, supervisors, auditors and admins — AQC Animal Health POC.",
}

export const viewport: Viewport = {
  themeColor: "#f3f4f6",
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-SG" className={`${jakarta.variable} ${plexMono.variable} h-full`}>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}

/**
 * Real-API configuration (NParksPetHealth API v1).
 *
 * API mode is on when `NEXT_PUBLIC_API_BASE_URL` is set. The browser never calls
 * that host directly: requests go to the same-origin `/backend` path and the
 * route handler in src/app/backend/[...path]/route.ts forwards them to the API. The API sends no CORS headers,
 * so a direct cross-origin call would be blocked by the browser.
 */
import type { IdentityProvider } from "@/types/domain"

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, "")

/** Same-origin prefix that src/app/backend/[...path]/route.ts forwards to `${API_BASE_URL}/api/v1`. */
export const API_PROXY_PREFIX = "/backend/api/v1"

export function isApiMode(): boolean {
  return API_BASE_URL !== ""
}

/**
 * Sign-in through `POST /auth/dev-token` (Development-only on the API). This is
 * the login method for now, so it is on unless NEXT_PUBLIC_ENABLE_DEV_LOGIN=false.
 */
export const DEV_LOGIN_ENABLED = process.env.NEXT_PUBLIC_ENABLE_DEV_LOGIN !== "false"

/**
 * The API grants dev tokens every permission, so a dev-token session opens every
 * screen in the app too (admin screens included), whatever role was picked.
 * Set NEXT_PUBLIC_DEV_FULL_ACCESS=false to keep the normal role permissions.
 */
export const DEV_FULL_ACCESS = process.env.NEXT_PUBLIC_DEV_FULL_ACCESS !== "false"

/** OIDC sign-in (`/auth/authorize` → IdP → `/auth/callback`). Off until NEXT_PUBLIC_ENABLE_OIDC_LOGIN=true. */
export const OIDC_LOGIN_ENABLED = process.env.NEXT_PUBLIC_ENABLE_OIDC_LOGIN === "true"

/**
 * OIDC provider used by each identity-provider button. The collection only
 * defines `singpass` and `corppass`; the mapping is configurable.
 */
export const OIDC_PROVIDER: Record<IdentityProvider, "singpass" | "corppass"> = {
  officer: process.env.NEXT_PUBLIC_OIDC_PROVIDER_OFFICER === "corppass" ? "corppass" : "singpass",
  contractor: process.env.NEXT_PUBLIC_OIDC_PROVIDER_CONTRACTOR === "singpass" ? "singpass" : "corppass",
}

/** Path of the OIDC redirect page; the full URL must be registered with the IdP. */
export const OIDC_CALLBACK_PATH = "/auth/callback"

/**
 * AI routing on the real API: `GET /observations/review-queue`, `GET /observations/{id}/ai-result`
 * and `POST /observations/{id}/route`. The backend hasn't finished these yet. NEXT_PUBLIC_AI_ROUTING:
 *   - `demo` (default): the three endpoints are answered in the browser by src/services/remote/triage-demo.ts
 *     with collection-shaped responses on the live animals; everything else stays on the live API.
 *     Review screens show a "Demo AI data" note. Routing decisions aren't saved.
 *   - `live`: call the real endpoints (the old NEXT_PUBLIC_ENABLE_AI_ROUTING=true also means this).
 *   - `off`: call nothing; the Review screen shows a "not connected yet" notice and review counts are left out.
 * Demo mode (no API base URL) keeps the full review flow on the in-browser data whatever this says.
 */
export type AiRoutingMode = "live" | "demo" | "off"

const AI_ROUTING_RAW = process.env.NEXT_PUBLIC_AI_ROUTING
export const AI_ROUTING_MODE: AiRoutingMode =
  AI_ROUTING_RAW === "live" || process.env.NEXT_PUBLIC_ENABLE_AI_ROUTING === "true" ? "live" : AI_ROUTING_RAW === "off" ? "off" : "demo"

/** True in API mode while the AI routing endpoints are switched off entirely. */
export function aiRoutingUnavailable(): boolean {
  return isApiMode() && AI_ROUTING_MODE === "off"
}

/** True in API mode while the AI routing endpoints are served from local demo responses. */
export function aiRoutingDemo(): boolean {
  return isApiMode() && AI_ROUTING_MODE === "demo"
}

/**
 * Cases (`/cases…`) and medication (`/medication/…`, `/animals/{id}/medication`) data in API mode:
 *   - `demo` (default): answered in the browser by src/services/remote/demo/ with collection-shaped
 *     responses built on the live staying animals; changes stay in memory until the page reloads.
 *   - `live`: call the real endpoints.
 * NEXT_PUBLIC_CASES_DATA and NEXT_PUBLIC_MEDICATION_DATA set each area on its own.
 */
export type DemoArea = "review" | "cases" | "medication"

const DATA_MODE: Record<Exclude<DemoArea, "review">, "live" | "demo"> = {
  cases: process.env.NEXT_PUBLIC_CASES_DATA === "live" ? "live" : "demo",
  medication: process.env.NEXT_PUBLIC_MEDICATION_DATA === "live" ? "live" : "demo",
}

/** True in API mode while this area is served from local demo responses instead of the API. */
export function isDemoData(area: DemoArea): boolean {
  if (area === "review") return aiRoutingDemo()
  return isApiMode() && DATA_MODE[area] === "demo"
}

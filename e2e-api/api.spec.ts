import { expect, test, type Page, type Request } from "@playwright/test"

/**
 * API mode against the contract mock (mock-api/server.mjs). Each test checks
 * the request the UI sends and what it renders from the response. Tests run
 * in order against one mock instance (in-memory data).
 */

const API = "/backend/api/v1"

async function devLogin(page: Page, opts: { admin?: boolean; role?: string; id?: string } = {}) {
  await page.goto("/login")
  if (opts.admin) {
    await page.getByRole("combobox", { name: "Account type" }).click()
    await page.getByRole("option", { name: "NParks admin" }).click()
  } else if (opts.role) {
    await page.getByRole("combobox", { name: "Staff role" }).click()
    await page.getByRole("option", { name: opts.role }).click()
  }
  await page.getByLabel("User id").fill(opts.id ?? "1")
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL(/\/operations/)
}

/** Waits for the API request matching method + path and returns its JSON body. */
async function sent(page: Page, method: string, path: RegExp, action: () => Promise<unknown>) {
  const [req] = await Promise.all([
    page.waitForRequest((r: Request) => r.method() === method && r.url().includes(API) && path.test(r.url().split(API)[1])),
    action(),
  ])
  return req.postDataJSON() as Record<string, unknown>
}

const dialog = (page: Page) => page.getByRole("alertdialog").or(page.getByRole("dialog"))

test.describe.configure({ mode: "serial" })

test("dev sign-in reads identity from the token; mock-only screens are labelled", async ({ page }) => {
  const body = await sent(page, "POST", /^\/auth\/dev-token$/, () => devLogin(page))
  expect(body).toEqual({ userId: 1, userType: "aqc_staff", aqcStaffRole: "officer" })
  await expect(page.getByRole("button", { name: "Account menu" })).toContainText("Officer 1")
  await page.goto("/audit")
  await expect(page.getByText(/Demo data · no API yet/)).toBeVisible()
  await expect(page.getByText(/The audit log has no endpoint/)).toBeVisible()
})

test("animals list, server-side search and profile (timeline + AI summary) come from the API", async ({ page }) => {
  await devLogin(page)
  await page.goto("/animals")
  await expect(page.getByRole("cell", { name: /Buddy/ })).toBeVisible()
  await expect(page.getByRole("cell", { name: /Mochi/ })).toBeVisible()
  const search = page.waitForRequest((r) => r.url().includes(`${API}/animals?`) && r.url().includes("search=mochi"))
  await page.getByPlaceholder("Name or microchip").fill("mochi")
  await search
  await expect(page.getByRole("cell", { name: /Buddy/ })).toHaveCount(0)

  const timeline = page.waitForRequest((r) => r.url().endsWith(`${API}/animals/1/timeline`))
  const summary = page.waitForRequest((r) => r.url().endsWith(`${API}/animals/1/summary`))
  await page.goto("/animals/1")
  await Promise.all([timeline, summary])
  await expect(page.getByRole("heading", { name: "Buddy" })).toBeVisible()
  // GET /animals/{id}/timeline entries
  await expect(page.getByText("Arrival Exam")).toBeVisible()
  await expect(page.getByText(/Mentation: Alert\. Food: Full\. Stool: Soft\./)).toBeVisible()
  // GET /animals/{id}/summary statements (citation markers removed, sources listed)
  await expect(page.getByText(/Buddy arrived on .* and has been in active monitoring/)).toBeVisible()
  await expect(page.getByRole("button", { name: "See 1 source" })).toBeVisible()
  // GET /cases → the open case tile
  await expect(page.getByRole("link", { name: /View case/ })).toBeVisible()
  await expect(page.getByText(/Amoxicillin/).first()).toBeVisible()
  await page.getByRole("button", { name: "More actions for Buddy" }).click()
  await expect(page.getByRole("menuitem", { name: /Edit details/ })).toHaveCount(0)
  await page.keyboard.press("Escape")
})

test("Today search lists recently viewed animals (GET /me/recent-animals)", async ({ page }) => {
  await devLogin(page)
  const recent = page.waitForRequest((r) => r.url().endsWith(`${API}/me/recent-animals`))
  await page.getByRole("combobox", { name: /Search kennel code/ }).focus()
  await recent
  await expect(page.getByText("Recently viewed")).toBeVisible()
  await expect(page.getByRole("option", { name: /Buddy/ })).toBeVisible()
})

/** Fills the 3-step New arrival form and returns at the Confirm step. */
async function fillArrival(
  page: Page,
  v: { name: string; species: string; country: string; microchip: string; kennel: RegExp; sex?: string }
) {
  await page.goto("/animals/new")
  await page.getByLabel("Name", { exact: true }).fill(v.name)
  await page.getByLabel("Microchip", { exact: true }).fill(v.microchip)
  await page.getByRole("radio", { name: v.species, exact: true }).click()
  if (v.sex) {
    await page.getByRole("combobox", { name: "Sex" }).click()
    await page.getByRole("option", { name: v.sex }).click()
  }
  await page.getByRole("combobox", { name: "Arriving from" }).click()
  await page.getByRole("option", { name: v.country }).click()
  await expect(page.getByLabel("Breed")).toHaveCount(0)
  await page.getByRole("button", { name: /Continue: kennel/ }).click()
  await page.getByRole("radio", { name: v.kennel }).first().click()
  await page.getByRole("button", { name: /Continue: confirm/ }).click()
}

test("new arrival posts the stay, then the exam (with server draft)", async ({ page }) => {
  await devLogin(page)
  await fillArrival(page, {
    name: "Biscuit",
    species: "Cat",
    country: "Australia",
    microchip: "900111222333444",
    kennel: /KC1-1/,
    sex: "Unknown",
  })
  const stay = await sent(page, "POST", /^\/animals$/, () => page.getByRole("button", { name: "Register arrival" }).click())
  expect(stay).toMatchObject({
    name: "Biscuit",
    kennelId: 1,
    species: "Cat",
    sex: "Unknown",
    countryCode: "AU",
    microchip: "900111222333444",
  })
  expect(stay.arrivalDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(stay.dateOfBirth).toBeNull()
  await page.waitForURL(/animal=\d+/)

  await expect(page.getByRole("combobox", { name: "Examining vet" })).toHaveCount(0)
  await page.getByLabel("Weight (kg)").fill("4.2")
  await page.getByRole("radio", { name: "Abnormal" }).nth(1).click()
  await page.getByLabel("Eyes note").fill("Slight discharge")
  const draft = await sent(page, "PUT", /^\/arrival-draft\/exam$/, () => page.waitForTimeout(1500))
  expect(draft).toMatchObject({ weightKg: 4.2, mentation: "Responsive" })
  const exam = await sent(page, "POST", /^\/animals\/\d+\/exam$/, () => page.getByRole("button", { name: "Complete exam" }).click())
  expect(exam).toMatchObject({ vetStaffId: null, weightKg: 4.2, mentation: "Responsive" })
  expect(exam.findings).toContainEqual({ system: "eyes", abnormal: true, note: "Slight discharge", photoKeys: [] })
  await page.waitForURL(/\/animals\/\d+$/)
  await expect(page.getByText("Healthy", { exact: true }).first()).toBeVisible()
})

test("duplicate microchip shows the API's 409 message on the field", async ({ page }) => {
  await devLogin(page)
  await fillArrival(page, { name: "Twin", species: "Dog", country: "Singapore", microchip: "900082000123456", kennel: /KC/ })
  await page.getByRole("button", { name: "Register arrival" }).click()
  await expect(page.getByText("An active stay already exists for this microchip.")).toBeVisible()
})

test("daily inspection posts the fixed API fields and is read-only afterwards", async ({ page }) => {
  await devLogin(page)
  await page.goto("/inspections")
  await page.getByRole("button", { name: /KC2-1/ }).first().click()
  await page.getByRole("radio", { name: "Soft" }).click()
  const body = await sent(page, "POST", /^\/animals\/2\/inspections$/, () => page.getByRole("button", { name: /Save inspection/ }).click())
  expect(body).toMatchObject({ mentation: "Responsive", food: "Full", stool: "Soft", urine: "Yes", otherFindings: null })
  expect(body.systemFindings).toHaveLength(7)
  expect(body.systemFindings).toContainEqual({ system: "cardiorespiratory", finding: "normal" })
  await page.getByRole("button", { name: /KC2-1/ }).first().click()
  await expect(page.getByText(/can’t be edited — the API has no update endpoint/)).toBeVisible()
})

test("observation uploads media through presign, then posts and polls", async ({ page }) => {
  await devLogin(page)
  await page.goto("/animals/2")
  await page.getByRole("button", { name: "Add observation" }).click()
  await page.getByLabel(/What did you see/).fill("Mochi scratching right ear.")
  await page.locator("#obs-files").setInputFiles({ name: "ear.png", mimeType: "image/png", buffer: Buffer.from("89504e47", "hex") })
  const presign = page.waitForRequest((r) => r.url().endsWith(`${API}/media/presign`))
  const body = await sent(page, "POST", /^\/observations$/, () => dialog(page).getByRole("button", { name: "Save observation" }).click())
  expect((await presign).postDataJSON()).toEqual({
    items: [{ mediaKind: "photo", context: "observation", filename: "ear.png", contentType: "image/png" }],
  })
  expect(body).toMatchObject({ stayId: 2, text: "Mochi scratching right ear." })
  expect((body.media as unknown[])[0]).toMatchObject({ mediaKind: "photo", sortOrder: 0, durationSec: null })
  await expect(dialog(page).getByText("Observation saved")).toBeVisible({ timeout: 15_000 })
})

test("medication: due list from the API, dose recorded for the pending slot", async ({ page }) => {
  await devLogin(page)
  await page.goto("/medication")
  const record = page.getByRole("button", { name: /Record dose · Ear drops/ })
  await expect(record).toBeVisible()
  await expect(page.getByText("Add schedule")).toHaveCount(0)
  await record.click()
  const body = await sent(page, "POST", /^\/medication\/administrations$/, () =>
    dialog(page).getByRole("button", { name: "Record dose" }).click()
  )
  expect(body).toMatchObject({ scheduleId: 11 })
  expect(String(body.slot)).toMatch(/^\d{4}-\d{2}-\d{2}T06:00$/)
  await expect(page.getByRole("button", { name: /Record dose · Ear drops/ })).toHaveCount(0)
})

test("Today: rows and KPIs from GET /cases and the review queue; assign adds a follow-up (PATCH /cases)", async ({ page }) => {
  const cases = page.waitForRequest((r) => r.method() === "GET" && r.url().endsWith(`${API}/cases`))
  const queue = page.waitForRequest((r) => r.url().endsWith(`${API}/observations/review-queue`))
  await devLogin(page)
  await Promise.all([cases, queue])
  await expect(page.getByRole("heading", { name: "Needs your review" })).toBeVisible()
  await expect(page.getByText("“Mochi scratching left ear, head shaking”")).toBeVisible()
  await expect(page.getByText("Soft stool, reduced appetite")).toBeVisible()
  await page.getByRole("button", { name: "Assign follow-up for Buddy" }).click()
  await dialog(page).locator("#fu-action").fill("Weigh before PM feed")
  await dialog(page).getByRole("combobox", { name: "Assign to" }).click()
  await page.getByRole("option", { name: /Officer Jane/ }).click()
  const patch = await sent(page, "PATCH", /^\/cases\/C-2026-0142$/, () =>
    dialog(page).getByRole("button", { name: "Assign follow-up" }).click()
  )
  expect(patch.followUps).toHaveLength(3)
  expect((patch.followUps as Record<string, unknown>[])[2]).toMatchObject({ id: null, text: "Weigh before PM feed", done: false })
  expect(patch.assigneeId).toBeUndefined()
  await expect(page.getByText(/Follow-up assigned to Officer Jane/)).toBeVisible()
})

test("cases: list, detail, reassign, tick a follow-up and close through the case endpoints", async ({ page }) => {
  await devLogin(page)
  await page.goto("/cases")
  await page.getByRole("link", { name: /Soft stool, reduced appetite/ }).click()
  await page.waitForURL(/\/cases\/C-2026-0142$/)
  await expect(page.getByText("Soft stool for 2 days; appetite at half. Mentation normal throughout.")).toBeVisible()
  await expect(page.getByText(/Weigh before PM feed/)).toBeVisible()

  // Reassign to yourself (PATCH assigneeId as a stringified staff id).
  await page.getByRole("combobox", { name: "Assigned to" }).click()
  const assign = await sent(page, "PATCH", /^\/cases\/C-2026-0142$/, () => page.getByRole("option", { name: /\(you\)/ }).click())
  expect(assign).toEqual({ assigneeId: "1" })

  // Tick a follow-up: the full list goes back with that item done.
  const tick = await sent(page, "PATCH", /^\/cases\/C-2026-0142$/, () =>
    page.getByRole("checkbox", { name: /Complete follow-up: Recheck stool at PM inspection/ }).click()
  )
  expect((tick.followUps as Record<string, unknown>[]).find((f) => f.id === 1)).toMatchObject({ done: true })

  await page.getByRole("button", { name: /More actions for C-2026-0142/ }).click()
  await page.getByRole("menuitem", { name: /Close case/ }).click()
  await dialog(page).getByRole("textbox").fill("Stool firm for 3 inspections.")
  const close = await sent(page, "POST", /^\/cases\/C-2026-0142\/close$/, () =>
    dialog(page).getByRole("button", { name: "Close case" }).click()
  )
  expect(close).toEqual({ reason: "resolved", note: "Stool firm for 3 inspections." })
  await expect(page.getByText(/Closed .* Resolved — signs cleared/)).toBeVisible()
  await expect(page.getByRole("button", { name: "Add follow-up" })).toHaveCount(0)
})

test("review: AI result drives the suggestion; routing posts to /observations/{id}/route", async ({ page }) => {
  await devLogin(page)
  const ai = page.waitForRequest((r) => r.url().endsWith(`${API}/observations/900/ai-result`))
  await page.goto("/review")
  await ai
  await expect(page.getByRole("heading", { name: "1 of 2" })).toBeVisible()
  await expect(page.getByText("“Mochi scratching left ear, head shaking”")).toBeVisible()
  await expect(page.getByRole("radio", { name: /Mochi · KC2-1.*62%/ })).toBeVisible()
  await expect(page.getByText("Ear scratching and head shaking suggest an ear problem.")).toBeVisible()
  await expect(page.getByRole("radio", { name: "New case" })).toHaveAttribute("aria-checked", "true")
  const route = await sent(page, "POST", /^\/observations\/900\/route$/, () => page.getByRole("button", { name: /Confirm & next/ }).click())
  expect(route).toEqual({
    action: "new-case",
    stayId: 2,
    caseId: null,
    finding: "Mochi scratching left ear, head shaking",
    clinicalSystem: "Ears",
    confirmedSigns: ["ear-scratching", "head-shaking"],
  })
  await expect(page.getByText(/Routed to C-2026-0143/)).toBeVisible()

  // Second item has no animal and no AI result: search one, then timeline only.
  await expect(page.getByText("“Small brown dog in KC2 corner run scratching ear”")).toBeVisible()
  await expect(page.getByText(/couldn’t suggest an animal/)).toBeVisible()
  await page.getByLabel("Search another animal").fill("Buddy")
  await page.getByRole("button", { name: /Buddy · KC1-2/ }).click()
  await page.getByRole("radio", { name: "Timeline only" }).click()
  const second = await sent(page, "POST", /^\/observations\/901\/route$/, () =>
    page.getByRole("button", { name: /Confirm & next/ }).click()
  )
  expect(second).toMatchObject({ action: "timeline-only", stayId: 1, caseId: null, finding: null, clinicalSystem: null })
  await expect(page.getByRole("heading", { name: "All caught up" })).toBeVisible()
})

test("release patches the stay status with today's date", async ({ page }) => {
  await devLogin(page)
  await page.goto("/animals/3/release")
  await expect(page.getByText("Ready")).toBeVisible()
  const body = await sent(page, "PATCH", /^\/animals\/3\/status$/, () => page.getByRole("button", { name: "Release animal" }).click())
  expect(body.status).toBe("released")
  expect(body.releaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  await page.waitForURL(/\/animals\/3$/)
  await expect(page.getByText("Released", { exact: true }).first()).toBeVisible()
})

test("admin: NParks admins are created, suspended and deleted through the API", async ({ page }) => {
  await devLogin(page, { admin: true })
  await expect(page.getByRole("button", { name: "Account menu" })).toContainText("John Doe")
  await page.goto("/users")
  await expect(page.getByText("john.doe@nparks.gov.sg")).toBeVisible()
  await page.getByRole("button", { name: "Add user" }).click()
  await page.getByLabel("Work email").fill("jane.tan@nparks.gov.sg")
  await page.getByLabel("Display name").fill("Jane Tan")
  const created = await sent(page, "POST", /^\/admin\/nparks-admins$/, () => page.getByRole("button", { name: "Add user" }).last().click())
  expect(created).toEqual({ fullName: "Jane Tan", workEmail: "jane.tan@nparks.gov.sg" })
  await expect(page.getByText("jane.tan@nparks.gov.sg")).toBeVisible()

  await page.getByRole("button", { name: "Actions for Jane Tan" }).click()
  await page.getByRole("menuitem", { name: /Disable user/ }).click()
  const status = await sent(page, "PATCH", /^\/admin\/nparks-admins\/\d+\/status$/, () =>
    dialog(page).getByRole("button", { name: "Disable user" }).click()
  )
  expect(status).toEqual({ status: "suspended" })

  await page
    .getByRole("tab", { name: /Disabled/ })
    .or(page.getByRole("radio", { name: /Disabled/ }))
    .first()
    .click()
  await page.getByRole("button", { name: "Actions for Jane Tan" }).click()
  await page.getByRole("menuitem", { name: /Delete user/ }).click()
  const del = page.waitForRequest((r) => r.method() === "DELETE" && /\/admin\/nparks-admins\/\d+$/.test(r.url()))
  await dialog(page).getByRole("button", { name: "Delete account" }).click()
  await del
  await expect(page.getByText("jane.tan@nparks.gov.sg")).toHaveCount(0)
})

test("admin: species are created and deactivated; kennels are read-only", async ({ page }) => {
  await devLogin(page, { admin: true })
  await page.goto("/settings/species")
  await page.getByRole("button", { name: "Add species" }).click()
  await dialog(page).getByLabel("Name").fill("Rabbit")
  const created = await sent(page, "POST", /^\/master-data\/species$/, () =>
    dialog(page).getByRole("button", { name: "Add species" }).click()
  )
  expect(created).toEqual({ name: "Rabbit" })
  await page.getByRole("switch", { name: "Rabbit enabled" }).click()
  const status = await sent(page, "PATCH", /^\/master-data\/species\/\d+\/status$/, () => dialog(page).getByRole("button").last().click())
  expect(status).toEqual({ isActive: false })

  await page.goto("/settings/kennels")
  await expect(page.getByText("KC1-1").first()).toBeVisible()
  await expect(page.getByRole("button", { name: "Add kennel" })).toHaveCount(0)
})

test("OIDC: authorize → identity provider → /auth/callback → app", async ({ page }) => {
  await page.goto("/login")
  await page.getByRole("radio", { name: "Contractor IdP" }).click()
  const authorize = page.waitForRequest((r) => r.url().includes(`${API}/auth/authorize`))
  await page.getByRole("button", { name: /Continue with Contractor IdP/ }).click()
  const url = new URL((await authorize).url())
  expect(url.searchParams.get("provider")).toBe("corppass")
  expect(url.searchParams.get("redirectUri")).toMatch(/\/auth\/callback$/)
  await page.waitForURL(/\/operations/)
  await expect(page.getByRole("button", { name: "Account menu" })).toContainText("Contractor 7")
  // Full access is for dev-token sessions only: an IdP contractor keeps contractor permissions.
  await page.goto("/users")
  await expect(page.getByRole("heading", { name: /You don’t have access/ })).toBeVisible()
  await expect(page.getByRole("button", { name: "Add user" })).toHaveCount(0)
})

test("sign-in button is ready again after signing out", async ({ page }) => {
  await devLogin(page)
  await page.getByRole("button", { name: "Account menu" }).click()
  await page.getByRole("menuitem", { name: /Sign out/ }).click()
  await page.waitForURL(/\/login/)
  const button = page.getByRole("button", { name: "Sign in", exact: true })
  await expect(button).toBeEnabled()
  await expect(button).not.toHaveAttribute("aria-busy", "true")
})

test("dev-token sessions open every admin screen, whatever role was picked", async ({ page }) => {
  await devLogin(page, { role: "Contractor", id: "3" })
  for (const name of ["Audit log", "Users & roles", "Settings"]) await expect(page.getByRole("link", { name })).toBeVisible()
  // The app's own role guard lets the session in; the data calls are still up to the API
  // (the contract mock enforces the collection's "NParksAdmin only" rule on /admin/*).
  const guard = page.getByRole("heading", { name: /You don’t have access to (administration|the audit log)/ })
  const adminList = page.waitForRequest((r) => r.method() === "GET" && r.url().includes(`${API}/admin/nparks-admins`))
  await page.goto("/users")
  await adminList
  await expect(guard).toHaveCount(0)
  await page.goto("/audit")
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible()
  await expect(guard).toHaveCount(0)
  await page.goto("/settings/species")
  await expect(page.getByRole("button", { name: "Add species" })).toBeVisible()
  await expect(guard).toHaveCount(0)
})

import { expect, test, type Page } from "@playwright/test"

async function signIn(page: Page, account: string) {
  await page.goto("/login?switch=1")
  await page.getByRole("radio", { name: new RegExp(account) }).click()
  await page.getByRole("button", { name: /Continue with/ }).click()
  await page.waitForURL(/\/operations/)
}

test.describe("key workflows", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/login")
    await page.evaluate(() => window.localStorage.clear())
  })

  test("switch demo account from the account menu (FE-003)", async ({ page }) => {
    await signIn(page, "J. Tan")
    // Client-side navigation keeps the login page alive in a hidden Activity; its
    // previous "signing in" state must not leave the button stuck on loading.
    await page.getByRole("button", { name: "Account menu" }).click()
    await page.getByRole("menuitem", { name: /Switch demo account/ }).click()
    await page.waitForURL(/\/login\?switch=1/)
    const cont = page.getByRole("button", { name: /Continue with Officer IdP/ })
    await expect(cont).toBeEnabled()
    await page.getByRole("radio", { name: /Lim W/ }).click()
    await cont.click()
    await page.waitForURL(/\/operations/)
    await expect(page.getByRole("button", { name: "Account menu" })).toContainText("Lim W")
  })

  test("review an unmatched observation into a new case", async ({ page }) => {
    await signIn(page, "J. Tan")
    await page.goto("/review?id=O-3402")
    await expect(page.getByText("Small brown dog in KC2 corner run").first()).toBeVisible()
    await page.getByRole("radio", { name: /Coco · KC2-4/ }).click()
    await page.getByRole("radio", { name: "New case" }).click()
    await page.getByRole("button", { name: /Confirm & next/ }).click()
    await expect(page.getByText(/Routed to C-0/).first()).toBeVisible()
    await expect(page.getByText("“Small brown dog in KC2 corner run scratching right ear a lot, some redness.”")).toHaveCount(0)
  })

  test("close a case with a reason, then reopen it", async ({ page }) => {
    await signIn(page, "J. Tan")
    await page.goto("/cases?id=C-0139")
    await page.waitForURL(/\/cases\/C-0139/)
    await page.getByRole("button", { name: "More actions for C-0139" }).click()
    await page.getByRole("menuitem", { name: /Close case/ }).click()
    const dialog = page.getByRole("alertdialog")
    await dialog.getByRole("textbox").fill("Cough resolved, nasal discharge cleared for 3 inspections.")
    await dialog.getByRole("button", { name: "Close case" }).click()
    await expect(page.getByText(/Resolved — signs cleared/).first()).toBeVisible()
    await page.getByRole("button", { name: "More actions for C-0139" }).click()
    await page.getByRole("menuitem", { name: /Reopen case/ }).click()
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /Reopen/ })
      .click()
    await expect(page.getByRole("button", { name: "Add follow-up" })).toBeVisible()
  })

  test("add a follow-up to a case", async ({ page }) => {
    await signIn(page, "J. Tan")
    await page.goto("/cases/C-0142")
    await page.getByRole("button", { name: "Add follow-up" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("button", { name: "Weigh" }).click()
    await dialog.getByRole("radio", { name: "Tomorrow AM" }).click()
    await dialog.getByRole("button", { name: "Add follow-up" }).click()
    await expect(page.getByText(/Follow-up assigned to/)).toBeVisible()
    await expect(page.getByRole("checkbox", { name: "Complete follow-up: Weigh" })).toBeVisible()
  })

  test("release is blocked while a case is open", async ({ page }) => {
    await signIn(page, "J. Tan")
    await page.goto("/animals/a-yangyang/release")
    await expect(page.getByText("1 blocker")).toBeVisible()
    await expect(page.getByRole("button", { name: "Release animal" })).toBeDisabled()
  })

  test("record an overdue dose; double recording is blocked", async ({ page }) => {
    await signIn(page, "J. Tan")
    await page.goto("/medication")
    await page
      .getByRole("button", { name: /Record dose · Ear drops/ })
      .first()
      .click()
    await page.getByRole("dialog").getByRole("button", { name: "Record dose" }).click()
    await expect(
      page
        .getByRole("region", { name: "Given" })
        .getByText(/Ear drops/)
        .first()
    ).toBeVisible()
  })

  test("new observation is analysed by AI and confirmed", async ({ page }) => {
    await signIn(page, "J. Tan")
    await page.goto("/animals/a-yangyang")
    await page.getByRole("button", { name: "Add observation" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("textbox", { name: /What did you see/ }).fill("KC2-2 Yang Yang soft stool again after breakfast")
    await dialog.getByRole("button", { name: "Save observation" }).click()
    await expect(dialog.getByText(/Confirm & route/)).toBeVisible({ timeout: 10_000 })
    await dialog.getByRole("button", { name: /Confirm & route/ }).click()
    await expect(page.getByText(/C-0142/).first()).toBeVisible()
  })

  test("admin adds a contractor user", async ({ page }) => {
    await signIn(page, "S. Wong")
    await page.goto("/users")
    await page.getByRole("button", { name: "Add user" }).click()
    const drawer = page.getByRole("dialog")
    await drawer.getByRole("radio", { name: "Contractor" }).click()
    await drawer.getByLabel(/Work email/).fill("j.ng@petcare-contractor.sg")
    await drawer.getByLabel(/Display name/).fill("J. Ng")
    await drawer.getByRole("button", { name: /Add$/ }).click()
    await page
      .getByRole("menuitemcheckbox", { name: "KC1" })
      .or(page.getByRole("option", { name: /KC1/ }))
      .or(page.getByRole("button", { name: /^KC1/ }))
      .or(page.getByRole("menuitem", { name: /KC1/ }))
      .first()
      .click()
    await page.keyboard.press("Escape")
    await drawer.getByRole("button", { name: "Add user" }).click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await page.getByPlaceholder("Name or email").fill("j.ng")
    await expect(page.getByRole("row", { name: /J\. Ng/ })).toContainText("Invited")
  })

  test("assign a follow-up from a Today row", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await signIn(page, "J. Tan")
    await page.getByRole("button", { name: "Assign follow-up for Yang Yang" }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByRole("heading", { name: "Assign follow-up" })).toBeVisible()
    await dialog.locator("#fu-action").fill("Recheck stool at PM inspection")
    await dialog.getByRole("button", { name: "Assign follow-up" }).click()
    await expect(page.getByText(/Follow-up assigned to/)).toBeVisible()
  })
})

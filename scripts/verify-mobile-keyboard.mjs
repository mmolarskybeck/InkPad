// Run against a local InkPad server with node scripts/verify-mobile-keyboard.mjs [url].
import assert from "node:assert/strict";
import { chromium, devices } from "playwright";

const browser = await chromium.launch();
try {
  const page = await browser.newPage(devices["iPhone 15"]);
  await page.goto(process.argv[2] ?? "http://127.0.0.1:2173");
  const codeTab = page.getByRole("tab", { name: "Code", exact: true });
  await codeTab.tap();
  await page.locator(".cm-line").filter({ hasText: "Nod curtly." }).first().tap();
  await page.locator(".cm-focused").waitFor();

  // Reproduce the split measurement: CSS dvh has already shrunk while
  // innerHeight still reports the larger layout viewport.
  await page.setViewportSize({ width: 393, height: 400 });
  await page.evaluate(() => {
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 760 });
    window.visualViewport.dispatchEvent(new Event("resize"));
  });
  await codeTab.waitFor({ state: "hidden" });
  await page.waitForFunction(() => {
    const scroller = document.querySelector(".cm-scroller");
    const cursor = document.querySelector(".cm-cursor-primary");
    if (!scroller || !cursor) return false;
    const bounds = scroller.getBoundingClientRect();
    const caret = cursor.getBoundingClientRect();
    return bounds.height > 0 && caret.top >= bounds.top && caret.bottom <= bounds.bottom;
  }, undefined, { timeout: 3000 });

  const app = await page.locator("main").boundingBox();
  const insert = await page.getByRole("button", { name: "Insert ->", exact: true }).boundingBox();
  assert.equal(app.height, 400);
  assert.ok(insert.y + insert.height <= 400, "The insert toolbar fits above the keyboard");
  assert.match(await page.locator(".cm-activeLine").textContent(), /Nod curtly/);

  await page.locator(".cm-content").blur();
  await page.setViewportSize({ width: 393, height: 760 });
  await codeTab.waitFor({ state: "visible" });
  assert.equal((await page.locator("main").boundingBox()).height, 760);

  console.log("Mobile editor and caret stay visible when the keyboard changes the viewport.");
} finally {
  await browser.close();
}

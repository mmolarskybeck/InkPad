// Capture the real save feedback at the wide toolbar tier, with and without motion.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const output = process.argv[3] ?? "/tmp/inkpad-saving-motion";
const browser = await chromium.launch();
try {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const directory = join(output, reducedMotion === "reduce" ? "reduced-wide" : "normal-wide");
    await mkdir(directory, { recursive: true });
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme: "dark", reducedMotion });
    const page = await context.newPage();
    await page.goto(process.argv[2] ?? "http://127.0.0.1:2173");
    await page.getByRole("button", { name: "Autosaved in this browser. Storage and export details", exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => {
      window.__saveCheckSamples = [];
      window.__saveCheckSamplingDone = false;
      const toolbar = document.querySelector('[data-testid="top-menu"]');
      if (!toolbar) return;
      const observer = new MutationObserver(() => {
        const path = toolbar.querySelector(".save-status-check-path.is-animating");
        if (!path) return;
        observer.disconnect();
        const started = performance.now();
        const sample = () => {
          window.__saveCheckSamples.push(parseFloat(getComputedStyle(path).strokeDashoffset));
          if (performance.now() - started < 600) requestAnimationFrame(sample);
          else window.__saveCheckSamplingDone = true;
        };
        requestAnimationFrame(sample);
      });
      observer.observe(toolbar, { attributes: true, childList: true, subtree: true });
    });
    const editor = page.locator(".cm-content");
    await editor.press("End");
    await editor.press("Enter");
    const indicator = page.locator(".save-status-spinner");
    await indicator.waitFor();
    const toolbar = page.getByTestId("top-menu");
    const clip = await toolbar.boundingBox();
    const frames = [];
    const started = Date.now();
    for (let index = 0; index < 9; index += 1) {
      const remaining = index * 150 - (Date.now() - started);
      if (remaining > 0) await page.waitForTimeout(remaining);
      const sample = await indicator.evaluate(element => {
        const button = element.closest("button");
        const title = document.querySelector('[data-testid="top-menu"] button[aria-label="Edit title"]');
        const box = item => {
          const rect = item.getBoundingClientRect();
          return [rect.x, rect.y, rect.width, rect.height];
        };
        const style = getComputedStyle(element);
        return {
          animation: style.animationName,
          transform: style.transform,
          button: box(button),
          title: box(title),
          indicator: box(element),
          accessibleName: button.getAttribute("aria-label"),
          indicatorHidden: element.closest("svg").getAttribute("aria-hidden"),
        };
      });
      const filename = `frame-${String(index).padStart(2, "0")}.png`;
      await page.screenshot({ path: join(directory, filename), clip });
      frames.push({ index, timeMs: Date.now() - started, image: filename, ...sample });
    }
    for (const frame of frames) {
      assert.deepEqual(frame.button, frames[0].button, "Save feedback never resizes or moves its button");
      assert.deepEqual(frame.title, frames[0].title, "Save feedback never resizes or moves the title");
      assert.equal(frame.accessibleName, "Saving changes. Storage and export details");
      assert.equal(frame.indicatorHidden, "true");
    }
    if (reducedMotion === "reduce") {
      assert.ok(frames.every(frame => frame.animation === "none"));
    } else {
      assert.ok(frames.every(frame => frame.animation === "save-status-spin"));
      assert.ok(new Set(frames.map(frame => frame.transform)).size > 1, "Loader visibly rotates while changes are pending");
    }
    await page.getByRole("button", { name: "Autosaved in this browser. Storage and export details", exact: true }).waitFor();
    await page.waitForFunction(() => window.__saveCheckSamplingDone);
    const drawSamples = await page.evaluate(() => window.__saveCheckSamples);
    if (reducedMotion === "reduce") {
      assert.ok(drawSamples.every(offset => offset === 0), "Reduced motion displays the complete check immediately");
    } else {
      assert.ok(drawSamples.some(offset => offset > 0 && offset < 1), "Check is observed partway through its draw");
      assert.equal(drawSamples.at(-1), 0, "Check finishes drawing");
    }
    await page.getByRole("heading", { name: "Saved in this browser" }).waitFor();
    await page.getByRole("button", { name: "Close save and backup details" }).click();
    await page.screenshot({ path: join(directory, "saved.png"), clip });
    await writeFile(join(directory, "report.json"), JSON.stringify({
      viewport: { width: 1400, height: 900 }, reducedMotion, frames,
      drawSamples,
      verified: ["loader visibly rotates while edits are pending", "check stroke draws on save completion", "stable title and button bounds", "stable accessible name", "reduced-motion disables spinner rotation and check drawing", "first saved edit opens backup details"],
      limitations: ["Chromium at a fixed desktop viewport; frame samples do not measure frame rate or other browser engines."],
    }, null, 2));
    await context.close();
  }
  console.log(`Verified save indicator, reduced motion, layout stability, and completion. Captures: ${output}`);
} finally {
  await browser.close();
}

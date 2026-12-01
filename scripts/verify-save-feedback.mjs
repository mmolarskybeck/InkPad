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
    const editor = page.locator(".cm-content");
    await editor.press("End");
    await editor.press("Enter");
    const dots = page.locator(".save-status-ellipsis");
    await dots.waitFor();
    const toolbar = page.getByTestId("top-menu");
    const clip = await toolbar.boundingBox();
    const frames = [];
    const started = Date.now();
    for (let index = 0; index < 9; index += 1) {
      const remaining = index * 150 - (Date.now() - started);
      if (remaining > 0) await page.waitForTimeout(remaining);
      const sample = await dots.evaluate(element => {
        const button = element.closest("button");
        const title = document.querySelector('[data-testid="top-menu"] button[aria-label="Edit title"]');
        const box = item => {
          const rect = item.getBoundingClientRect();
          return [rect.x, rect.y, rect.width, rect.height];
        };
        const style = getComputedStyle(element, "::after");
        return {
          content: style.content,
          animation: style.animationName,
          button: box(button),
          title: box(title),
          dots: box(element),
          accessibleName: button.getAttribute("aria-label"),
          dotsHidden: element.getAttribute("aria-hidden"),
        };
      });
      const filename = `frame-${String(index).padStart(2, "0")}.png`;
      await page.screenshot({ path: join(directory, filename), clip });
      frames.push({ index, timeMs: Date.now() - started, image: filename, ...sample });
    }
    for (const frame of frames) {
      assert.deepEqual(frame.button, frames[0].button, "Dots never resize or move the save button");
      assert.deepEqual(frame.title, frames[0].title, "Dots never resize or move the title");
      assert.equal(frame.accessibleName, "Saving changes. Storage and export details");
      assert.equal(frame.dotsHidden, "true");
    }
    const contents = [...new Set(frames.map(frame => frame.content))];
    if (reducedMotion === "reduce") {
      assert.deepEqual(contents, ['"..."']);
      assert.ok(frames.every(frame => frame.animation === "none"));
    } else {
      assert.deepEqual(contents.sort(), ['"."', '".."', '"..."'].sort());
    }
    await page.getByRole("button", { name: "Autosaved in this browser. Storage and export details", exact: true }).waitFor();
    assert.equal(await dots.count(), 0, "Animation is removed after persistence");
    await page.screenshot({ path: join(directory, "saved.png"), clip });
    await writeFile(join(directory, "report.json"), JSON.stringify({
      viewport: { width: 1400, height: 900 }, reducedMotion, frames,
      verified: ["one/two/three-dot cycle or static reduced-motion dots", "stable title and button bounds", "stable accessible name", "animation removed after save"],
      limitations: ["Chromium at a fixed desktop viewport; frame samples do not measure frame rate or other browser engines."],
    }, null, 2));
    await context.close();
  }
  console.log(`Verified dot cycle, reduced motion, layout stability, and completion. Captures: ${output}`);
} finally {
  await browser.close();
}

// Run against the dev server: node scripts/verify-playable-export.mjs [url]
// Uses a fresh browser profile and writes downloads/screenshots only to a temp directory.
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import JSZip from "jszip";
import { chromium } from "playwright";

const output = await mkdtemp(join(tmpdir(), "inkpad-export-"));
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto(process.argv[2] ?? "http://127.0.0.1:2173");
  await page.locator(".cm-content").waitFor();
  await page.getByRole("button", { name: /^(Auto)?[Ss]aved in this browser.*Storage and export details/ }).waitFor();

  await page.getByRole("button", { name: "Open", exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByText("Open from disk…", { exact: true }).click();
  await (await chooser).setFiles({
    name: "offline-proof.ink",
    mimeType: "text/plain",
    buffer: Buffer.from("# title: Offline proof\nThe door creaks open.\n+ [Go inside]\n    Inside at last.\n    -> END\n+ [Stay outside]\n    Outside in the rain.\n    -> END\n"),
  });
  await page.getByRole("button", { name: /^(Auto)?[Ss]aved in this browser.*Storage and export details/ }).waitFor();

  const dialog = page.getByRole("dialog");
  async function openPlayableExport() {
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("menuitem", { name: /Playable HTML/ }).click();
    await dialog.getByRole("button", { name: "Download HTML", exact: true }).waitFor();
    assert.equal(await dialog.getByRole("button", { name: "Download ZIP", exact: true }).count(), 0);
    assert.equal(await dialog.getByRole("switch", { name: "Author guide" }).isChecked(), false);
    assert.equal(await dialog.getByRole("switch", { name: "Editable project source" }).isChecked(), false);
  }

  await openPlayableExport();

  // A failed export keeps the dialog and its selections available for retry.
  await context.route("**/templates/story-template.html", route => route.abort());
  await dialog.getByRole("button", { name: "Download HTML", exact: true }).click();
  await dialog.getByRole("alert").waitFor();
  assert.equal(await dialog.isVisible(), true);
  await context.unroute("**/templates/story-template.html");

  const guide = dialog.getByRole("switch", { name: "Author guide" });
  const source = dialog.getByRole("switch", { name: "Editable project source" });
  await guide.check();
  await dialog.getByRole("button", { name: "Download ZIP", exact: true }).waitFor();
  await dialog.getByRole("alert").waitFor({ state: "hidden" });
  await guide.uncheck();

  for (const [variant, includeGuide, includeSource] of [
    ["html", false, false],
    ["guide", true, false],
    ["source", false, true],
    ["both", true, true],
  ]) {
    const isZip = includeGuide || includeSource;
    if (isZip) {
      await openPlayableExport();
      await guide.setChecked(includeGuide);
      await source.setChecked(includeSource);
    }
    const pendingDownload = page.waitForEvent("download");
    await dialog.getByRole("button", { name: isZip ? "Download ZIP" : "Download HTML", exact: true }).click();
    const download = await pendingDownload;
    const filename = download.suggestedFilename();
    assert.equal(filename, isZip ? "Offline proof.zip" : "Offline proof.html");
    const downloadPath = join(output, `${variant}-${filename}`);
    await download.saveAs(downloadPath);
    await page.getByText(`Download started: ${filename}`, { exact: true }).first().waitFor();
    await dialog.waitFor({ state: "hidden" });

    let htmlPath = downloadPath;
    if (isZip) {
      const zip = await JSZip.loadAsync(await readFile(downloadPath));
      assert.deepEqual(Object.keys(zip.files).sort(), [
        ...(includeGuide ? ["README.html"] : []),
        "index.html",
        ...(includeSource ? ["source.inkpad"] : []),
      ]);
      if (includeGuide && includeSource) {
        assert.match(await zip.file("README.html").async("string"), /source\.inkpad/);
      }
      if (includeSource) {
        const project = await JSZip.loadAsync(await zip.file("source.inkpad").async("uint8array"));
        assert.ok(Object.keys(project.files).some(name => name.endsWith(".ink")));
      }
      htmlPath = join(output, `${variant}-index.html`);
      await writeFile(htmlPath, await zip.file("index.html").async("string"));
    }
    const offline = await browser.newContext({ offline: true });
    const player = await offline.newPage();
    const errors = [];
    player.on("pageerror", error => errors.push(error.message));
    await player.goto(pathToFileURL(htmlPath).href);
    await player.screenshot({ path: join(output, "offline-start.png") });
    assert.deepEqual(errors, [], `Offline runtime errors; artifacts: ${output}`);
    await player.locator("#choices .choice").filter({ hasText: /^Go inside$/ }).click();
    await player.getByText("Inside at last.", { exact: true }).waitFor();
    await player.locator("#restart").click();
    await player.locator("#choices .choice").filter({ hasText: /^Stay outside$/ }).click();
    await player.getByText("Outside in the rain.", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await player.screenshot({ path: join(output, `${variant}-offline.png`) });
    await offline.close();
  }
  const run = page.getByTestId("top-menu").getByRole("button", { name: "Run story", exact: true });
  await run.click();
  await page.getByRole("button", { name: /Go inside/ }).waitFor();
  await page.setViewportSize({ width: 1000, height: 900 });
  const dock = page.getByRole("region", { name: "Problems and inspectors dock" });
  const divider = dock.getByRole("button", { name: /^Inspector divider:/ });
  const variablesTab = dock.getByRole("tab", { name: /^Variables/ });
  await variablesTab.click();
  const dockHeight = (await dock.boundingBox()).height;
  await divider.click();

  // A live error leaves the dock alone. Failed Run restores it at the same height on Problems.
  const editor = page.locator(".cm-content");
  await editor.fill("Opening\n-> missing_target\n");
  const staleMessage = page.getByRole("status").filter({ hasText: "1 compile error. Showing the last successful run." });
  const viewProblems = page.getByRole("button", { name: "View problems", exact: true });
  await staleMessage.waitFor();
  assert.equal(await dock.getAttribute("data-collapsed"), "true");
  const diagnostic = dock.getByText(/Divert target not found/);
  await run.click();
  await diagnostic.waitFor();
  assert.equal((await dock.boundingBox()).height, dockHeight);
  await viewProblems.waitFor({ state: "hidden" });
  await page.locator(".cm-gutter-lint .cm-lint-marker-error").waitFor();
  await page.waitForFunction(() => {
    const selection = window.getSelection();
    const line = selection?.anchorNode?.parentElement?.closest(".cm-line");
    return selection?.isCollapsed && selection.anchorOffset === 0 && line?.textContent === "-> missing_target";
  });
  await variablesTab.click();
  await viewProblems.click();
  await diagnostic.waitFor();
  await divider.click();
  await editor.press("Control+Enter");
  await diagnostic.waitFor();

  await editor.fill("Opening\n* [A] -> missing_target\n* [B] -> missing_other\n");
  await page.getByRole("button", { name: "Next error", exact: true }).waitFor();
  await run.click();
  await page.getByText("Error 1 of 2", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Next error", exact: true }).click();
  await page.locator(".cm-activeLine").filter({ hasText: "missing_other" }).waitFor();
  await page.getByRole("button", { name: "Previous error", exact: true }).click();
  await page.locator(".cm-activeLine").filter({ hasText: "missing_target" }).waitFor();
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.screenshot({ path: join(output, "desktop.png") });
  await page.getByTestId("top-menu").getByRole("button", { name: "Edit title", exact: true }).click();
  await page.getByTestId("top-menu").getByRole("textbox").fill("Twelfth Night");
  await page.getByTestId("top-menu").getByRole("textbox").press("Enter");
  for (const width of [1120, 1400, 1710]) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator(".cm-content").fill(`// Checking width ${width}\n-> missing_target\n`);
    await page.getByRole("button", { name: "Saving changes. Storage and export details", exact: true }).waitFor();
    const title = page.getByTestId("top-menu").getByRole("button", { name: "Edit title", exact: true }).locator("span").first();
    assert.ok(await title.evaluate(element => element.scrollWidth <= element.clientWidth), `Twelfth Night stays readable while saving at ${width}px`);
    await page.screenshot({ path: join(output, `typing-${width}.png`) });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: /^(Auto)?[Ss]aved in this browser.*Storage and export details/ }).waitFor();
  const toolbar = await page.getByTestId("top-menu").boundingBox();
  const help = await page.getByRole("button", { name: /Storage and export details/ }).boundingBox();
  assert.ok(help.y >= toolbar.y && help.y + help.height <= toolbar.y + toolbar.height, "Storage help fits inside the phone toolbar");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: join(output, "mobile.png") });
  await page.getByTestId("top-menu").getByRole("button", { name: "Edit title", exact: true }).click();
  const titleInput = page.getByTestId("top-menu").getByRole("textbox");
  await titleInput.fill("A very long project title that should never push the save status or writing controls off screen");
  await titleInput.press("Enter");
  for (const width of [320, 390, 768, 1120, 1400]) {
    await page.setViewportSize({ width, height: 900 });
    const status = page.getByRole("button", { name: /^(Auto)?[Ss]aved in this browser.*Storage and export details/ });
    await status.waitFor();
    const bounds = await status.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width, `Save status fits at ${width}px`);
    await status.click();
    await page.getByRole("heading", { name: "Save & backup", exact: true }).waitFor();
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter(animation => animation.effect.getTiming().iterations !== Infinity)
      .map(animation => animation.finished.catch(() => {}))));
    await page.screenshot({ path: join(output, `storage-${width}.png`) });
    await page.keyboard.press("Escape");
  }
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some(button =>
    /saved in this browser.*Storage and export details/i.test(button.getAttribute("aria-label") ?? "")
    && button.textContent.trim() === ""));
  await page.screenshot({ path: join(output, "settled-save-status.png") });
  const statusButton = page.getByRole("button", { name: /Storage and export details/ });
  await statusButton.click();
  await page.getByRole("button", { name: "Manage projects", exact: true }).click();
  const projectsDialog = page.getByRole("dialog", { name: "Projects", exact: true });
  await projectsDialog.waitFor();
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter(animation => animation.effect.getTiming().iterations !== Infinity)
    .map(animation => animation.finished.catch(() => {}))));
  assert.ok(await projectsDialog.evaluate(element => element.contains(document.activeElement)), "Project manager receives focus");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Projects", exact: true }).waitFor({ state: "hidden" });
  await statusButton.click();
  const storyDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Back up this story", exact: true }).click();
  const storyBackup = await storyDownload;
  assert.ok(storyBackup.suggestedFilename().endsWith(".ink"));
  const storyBackupPath = join(output, "story-backup.ink");
  await storyBackup.saveAs(storyBackupPath);
  assert.match(await readFile(storyBackupPath, "utf8"), /Checking width 1710/);

  await page.getByTestId("top-menu").getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("menuitem", { name: "New ink file", exact: true }).click();
  await page.keyboard.press("Escape");
  await statusButton.click();
  const backupDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Back up this project", exact: true }).click();
  const backup = await backupDownload;
  assert.ok(backup.suggestedFilename().endsWith(".inkpad"));
  const backupPath = join(output, "project-backup.inkpad");
  await backup.saveAs(backupPath);
  const projectBackup = await JSZip.loadAsync(await readFile(backupPath));
  const manifest = JSON.parse(await projectBackup.file("inkpad.json").async("string"));
  assert.equal(manifest.files.length, 2);
  for (const file of manifest.files) assert.ok(projectBackup.file(file));
  for (const theme of ["Dark", "Light", "High contrast"]) {
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
    const settings = page.getByRole("dialog", { name: "Settings", exact: true });
    await settings.getByRole("tab", { name: "InkPad", exact: true }).click();
    await settings.getByRole("combobox", { name: "InkPad theme", exact: true }).click();
    await page.getByRole("option", { name: theme, exact: true }).click();
    await settings.getByRole("button", { name: "Close", exact: true }).click();
    await settings.waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 390, height: 844 });
    await statusButton.click();
    const panel = page.getByRole("dialog", { name: "Save & backup", exact: true });
    await panel.waitFor();
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter(animation => animation.effect.getTiming().iterations !== Infinity)
      .map(animation => animation.finished.catch(() => {}))));
    const exportBounds = await panel.getByRole("button", { name: "Back up this project", exact: true }).boundingBox();
    const manageBounds = await panel.getByRole("button", { name: "Manage projects", exact: true }).boundingBox();
    const panelBounds = await panel.boundingBox();
    assert.equal(exportBounds.width, manageBounds.width, `${theme}: action widths match`);
    assert.equal(exportBounds.height, manageBounds.height, `${theme}: action heights match`);
    assert.ok(exportBounds.width >= panelBounds.width - 32 && exportBounds.width < panelBounds.width, `${theme}: actions align to the panel's content width`);
    const contrast = await panel.evaluate(element => {
      const rgb = color => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const luminance = color => rgb(color).map(value => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      }).reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
      return [...element.querySelectorAll("h2, p, button")].map(item => {
        let surface = item;
        while (surface.parentElement && getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)") surface = surface.parentElement;
        const foreground = luminance(getComputedStyle(item).color);
        const background = luminance(getComputedStyle(surface).backgroundColor);
        return { text: item.textContent.trim(), ratio: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05) };
      });
    });
    for (const item of contrast) assert.ok(item.ratio >= 4.5, `${theme}: ${item.text} contrast ${item.ratio.toFixed(2)}`);
    await page.screenshot({ path: join(output, `panel-${theme.toLowerCase().replaceAll(" ", "-")}.png`) });
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
  }
  console.log(`Verified export failure/retry, HTML and ZIP downloads, offline playback, title visibility, panel actions, and theme contrast. Artifacts: ${output}`);
} finally {
  await browser.close();
}

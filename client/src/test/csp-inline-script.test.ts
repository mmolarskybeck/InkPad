import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Both hosts ship a strict script-src that allows index.html's inline scripts
// by hash. Editing one without updating its hash silently disables it (the
// first-paint theme, the desktop editor preload) in production only.
const repoRoot = path.resolve(__dirname, "../../..");
const read = (relativePath: string) => readFileSync(path.join(repoRoot, relativePath), "utf8");

function inlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  for (const match of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
    const attrs = match[1] ?? "";
    if (attrs.includes("src=") || attrs.includes("application/ld+json")) continue;
    hashes.push(`'sha256-${createHash("sha256").update(match[2]).digest("base64")}'`);
  }
  return hashes;
}

describe("inline script CSP hashes", () => {
  const hashes = inlineScriptHashes(read("client/index.html"));

  it("finds the inline scripts", () => {
    expect(hashes.length).toBeGreaterThan(0);
  });

  it.each(["vercel.json", "client/public/_headers"])("%s allows every inline script", (file) => {
    const policy = read(file);
    for (const hash of hashes) expect(policy).toContain(hash);
  });
});

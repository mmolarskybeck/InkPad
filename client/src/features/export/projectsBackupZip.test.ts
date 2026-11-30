import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { createSingleFileProject } from "@/lib/ink-project";
import { parseInkPadBundle } from "@/lib/inkpad-bundle";
import type { StoredInkDocument } from "@/lib/file-operations";
import { createProjectsBackupZip } from "./projectsBackupZip";

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === "function") {
    return blob.arrayBuffer();
  }
  return new Response(blob).arrayBuffer();
}

describe("createProjectsBackupZip", () => {
  it("bundles both serialized projects and legacy raw ink files into unique .inkpad archives", async () => {
    const project = createSingleFileProject({
      name: "Lantern Story",
      fileName: "main.ink",
      content: "=== start ===\nHello from Lantern.\n-> END\n",
      explicit: true,
    });

    const docs: StoredInkDocument[] = [
      {
        name: "lantern-story.inkpad",
        content: JSON.stringify(project),
        settings: { title: "Lantern Story", author: "Marina" },
        lastModified: 1700000000000,
      },
      {
        name: "lantern-story.ink",
        content: "=== legacy ===\nRaw ink file.\n-> END\n",
        lastModified: 1700000001000,
      },
    ];

    const result = await createProjectsBackupZip(docs, new Date(2026, 10, 30));

    expect(result.filename).toBe("inkpad-projects-backup-2026-11-30.zip");
    expect(result.count).toBe(2);

    const outerZip = await JSZip.loadAsync(await blobToArrayBuffer(result.blob));
    const entryNames = Object.keys(outerZip.files).sort();
    expect(entryNames).toEqual([
      "Lantern Story-2.inkpad",
      "Lantern Story.inkpad",
      "README.txt",
    ]);

    const readme = await outerZip.file("README.txt")!.async("string");
    expect(readme).toContain("https://inkpad.moretta.dev");

    const firstBundle = await parseInkPadBundle(
      await outerZip.file("Lantern Story.inkpad")!.async("arraybuffer"),
    );
    expect(firstBundle.project.name).toBe("Lantern Story");
    expect(firstBundle.project.files["main.ink"]?.content).toContain("Hello from Lantern.");
    expect(firstBundle.settings?.author).toBe("Marina");

    const secondBundle = await parseInkPadBundle(
      await outerZip.file("Lantern Story-2.inkpad")!.async("arraybuffer"),
    );
    expect(secondBundle.project.files["lantern-story.ink"]?.content).toContain("Raw ink file.");
  });
});

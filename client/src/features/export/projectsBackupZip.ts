import JSZip from "jszip";
import type { StoredInkDocument } from "@/lib/file-operations";
import { getDisplayTitleFromFilename, getFilename, replaceFilenameExtension } from "@/lib/filename-utils";
import { createSingleFileProject, parseInkProject } from "@/lib/ink-project";
import { createInkPadBundleBlob } from "@/lib/inkpad-bundle";
import type { InkProject } from "@/types/ink-project";

function documentToProject(doc: StoredInkDocument): InkProject {
  try {
    return parseInkProject(doc.content);
  } catch {
    return createSingleFileProject({
      name: getDisplayTitleFromFilename(doc.name),
      fileName: replaceFilenameExtension(doc.name, ".ink"),
      content: doc.content,
      explicit: true,
    });
  }
}

function getUniqueArchiveFilename(baseName: string, usedLower: Set<string>): string {
  const safeName = getFilename(baseName.replace(/\.(?:inkpad|ink)$/i, ""), ".inkpad");
  if (!usedLower.has(safeName.toLowerCase())) {
    usedLower.add(safeName.toLowerCase());
    return safeName;
  }

  const stem = safeName.replace(/\.inkpad$/i, "");
  let counter = 2;
  while (true) {
    const candidate = `${stem}-${counter}.inkpad`;
    if (!usedLower.has(candidate.toLowerCase())) {
      usedLower.add(candidate.toLowerCase());
      return candidate;
    }
    counter += 1;
  }
}

function formatBackupDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export interface ProjectsBackupZipResult {
  blob: Blob;
  filename: string;
  count: number;
}

export async function createProjectsBackupZip(
  documents: StoredInkDocument[],
  now: Date = new Date(),
): Promise<ProjectsBackupZipResult> {
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const doc of documents) {
    const project = documentToProject(doc);
    const preferredBase = project.exportNameBase || project.name || doc.name;
    const archiveFilename = getUniqueArchiveFilename(preferredBase, usedNames);
    const bundleBlob = await createInkPadBundleBlob(project, doc.settings);
    zip.file(archiveFilename, bundleBlob);
  }

  zip.file(
    "README.txt",
    [
      "InkPad Projects Backup",
      "======================",
      "",
      "Each .inkpad file in this archive is a complete InkPad project bundle",
      "(including all ink files and story settings).",
      "",
      "To import a project on the new InkPad site:",
      "1. Unzip this backup folder.",
      "2. Visit https://inkpad.moretta.dev",
      "3. Choose File > Open project (or drag and drop a .inkpad file into the editor).",
      "",
    ].join("\n"),
  );

  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/zip",
  });

  return {
    blob,
    filename: `inkpad-projects-backup-${formatBackupDate(now)}.zip`,
    count: documents.length,
  };
}

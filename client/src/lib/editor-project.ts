import type { StoredInkDocument, StoredStorySettings } from "@/lib/file-operations";
import { createSingleFileProject, getProjectStorageName, tryParseInkProject } from "@/lib/ink-project";
import { getDisplayTitleFromFilename } from "@/lib/filename-utils";
import type { InkProject } from "@/types/ink-project";

export function readEditorProject(
  file: Pick<StoredInkDocument, "name" | "content" | "settings">,
): { project: InkProject; settings: StoredStorySettings } {
  const project = tryParseInkProject(file.content) ?? createSingleFileProject({
    name: file.settings?.title ?? getDisplayTitleFromFilename(file.name),
    fileName: file.name,
    content: file.content,
    explicit: true,
  });
  return {
    project,
    settings: {
      title: file.settings?.title ?? project.name,
      author: file.settings?.author,
      htmlExport: file.settings?.htmlExport,
      storyTypeface: file.settings?.storyTypeface ?? file.settings?.htmlExport?.font,
      previewMode: file.settings?.previewMode ?? "transcript",
    },
  };
}

export function projectSaveSnapshot(project: InkProject, settings: StoredStorySettings) {
  return {
    projectId: project.id,
    fileName: getProjectStorageName(project),
    content: JSON.stringify(project, null, 2),
    settings,
  };
}

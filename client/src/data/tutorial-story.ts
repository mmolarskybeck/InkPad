import tutorialStoryRaw from "./tutorial-story.ink?raw";
import type { StoredStorySettings } from "@/lib/file-operations";
import { createSingleFileProject } from "@/lib/ink-project";

/** The tutorial story InkPad opens on first run and from Help. */
export const TUTORIAL_STORY = tutorialStoryRaw;
export const TUTORIAL_NAME = "The Last Train";
/** Stable storage name, so Help can reopen the reader's copy instead of making new ones. */
export const TUTORIAL_FILE_NAME = "the-last-train.ink";

export function createTutorialProject() {
  return createSingleFileProject({
    name: TUTORIAL_NAME,
    fileName: TUTORIAL_FILE_NAME,
    content: TUTORIAL_STORY,
  });
}

export function createTutorialSettings(): StoredStorySettings {
  return { title: TUTORIAL_NAME, author: "", previewMode: "transcript" };
}

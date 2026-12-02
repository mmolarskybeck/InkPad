import { describe, expect, it } from "vitest";
import { describeSaveError, shouldOpenFirstEditSaveDetails } from "./save-feedback";

const savedCurrentEdit = {
  editedProjectId: "project-a",
  latestProjectId: "project-a",
  latestFileName: "story.ink",
  latestContent: "edited project snapshot",
  savedFileName: "story.ink",
  savedContent: "edited project snapshot",
  alreadySeen: false,
};

describe("first-edit save details prompt", () => {
  it("waits for a meaningful edit and an exact successful save", () => {
    expect(shouldOpenFirstEditSaveDetails({ ...savedCurrentEdit, editedProjectId: null })).toBe(false);
    expect(shouldOpenFirstEditSaveDetails({ ...savedCurrentEdit, savedContent: "startup snapshot" })).toBe(false);
    expect(shouldOpenFirstEditSaveDetails(savedCurrentEdit)).toBe(true);
  });

  it("does not open for an old project write after switching projects", () => {
    expect(shouldOpenFirstEditSaveDetails({ ...savedCurrentEdit, editedProjectId: "project-a", latestProjectId: "project-b" })).toBe(false);
  });

  it("waits for the corrective write when content changes during a save", () => {
    expect(shouldOpenFirstEditSaveDetails({ ...savedCurrentEdit, savedContent: "older edit" })).toBe(false);
    expect(shouldOpenFirstEditSaveDetails(savedCurrentEdit)).toBe(true);
  });

  it("opens only once per browser", () => {
    expect(shouldOpenFirstEditSaveDetails({ ...savedCurrentEdit, alreadySeen: true })).toBe(false);
  });
});

describe("save error descriptions", () => {
  it("maps storage quota errors to useful recovery guidance", () => {
    expect(describeSaveError(new Error("Storage quota exceeded. Please export your work.")))
      .toBe("Browser storage is full. Free up space and try saving again.");
  });

  it("explains browser permission and storage availability errors", () => {
    expect(describeSaveError(new DOMException("Blocked", "SecurityError")))
      .toContain("blocked access to local storage");
    expect(describeSaveError(new DOMException("Aborted", "AbortError")))
      .toContain("Browser storage became unavailable");
  });

  it("uses a neutral explanation for unknown failures", () => {
    expect(describeSaveError(new Error("Internal failure 0x42")))
      .toBe("An error prevented saving your latest changes.");
  });
});

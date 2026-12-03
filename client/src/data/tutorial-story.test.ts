import { describe, expect, it } from "vitest";
import { Story } from "inkjs";
import { compileInkProject } from "@/workers/compile-ink-project";
import { TUTORIAL_FILE_NAME, TUTORIAL_STORY } from "./tutorial-story";

function compileTutorial(source = TUTORIAL_STORY) {
  return compileInkProject({
    type: "compile",
    requestId: "tutorial",
    entryFile: TUTORIAL_FILE_NAME,
    files: { [TUTORIAL_FILE_NAME]: source },
  });
}

function playTutorial(choices: string[]) {
  const response = compileTutorial();
  if (response.type !== "compile-success") throw new Error("Tutorial did not compile");
  const story = new Story(response.storyJson);
  let text = story.ContinueMaximally();
  for (const label of choices) {
    const choice = story.currentChoices.find((option) => option.text === label);
    if (!choice) {
      throw new Error(`No "${label}" choice. Offered: ${story.currentChoices.map((option) => option.text).join(", ")}`);
    }
    story.ChooseChoiceIndex(choice.index);
    text += story.ContinueMaximally();
  }
  return { story, text };
}

describe("tutorial story", () => {
  it("compiles with no errors or warnings, since it's the first thing a new writer sees", () => {
    const response = compileTutorial();
    expect(response.type === "compile-error" ? response.errors : []).toEqual([]);
    expect(response.warnings ?? []).toEqual([]);
  });

  it("can be played from the station to the end", () => {
    const { story, text } = playTutorial([
      "Buy a coffee",
      "Search the ticket booth",
      "Walk to the gate",
      "Unlock the gate",
    ]);
    expect(text).toContain("The brass key is heavy in your pocket.");
    expect(text).toContain("You spend your last coins on a warm roll.");
    expect(story.canContinue).toBe(false);
    expect(story.currentChoices).toHaveLength(0);
  });

  it("hides the coffee once the coins run out and the booth once searched", () => {
    const { story } = playTutorial(["Buy a coffee", "Buy a coffee", "Search the ticket booth"]);
    expect(story.currentChoices.map((choice) => choice.text)).toEqual(["Walk to the gate"]);
  });

  it("keeps the gate locked without the key", () => {
    const { story } = playTutorial(["Walk to the gate"]);
    expect(story.currentChoices.map((choice) => choice.text)).toEqual(["Go back to the platform"]);
  });

  // Each TRY comment promises a visible change; check the edits still compile.
  it.each([
    ["VAR has_key = false", "VAR has_key = true"],
    ["VAR coins = 2", "VAR coins = 0"],
    ["* [Search the ticket booth]", "* Search the ticket booth"],
    ["+ {has_key} [Unlock the gate]", "+ {not has_key} [Unlock the gate]"],
  ])("still compiles after the TRY edit %s → %s", (before, after) => {
    expect(TUTORIAL_STORY).toContain(before);
    const response = compileTutorial(TUTORIAL_STORY.replace(before, after));
    expect(response.type).toBe("compile-success");
  });
});

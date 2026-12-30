import assert from "node:assert/strict";
import { test } from "node:test";
import { applyChange, checkRule, understand } from "./corrections";
import type { TextPiece } from "./types";

const post = (text: string, platform: TextPiece["platform"] = "linkedin"): TextPiece => ({
  id: "p", day: "Wed", time: "08:00", platform, expert: "priya", job: "deepen", title: "A post", caption: "", hashtags: ["#a", "#b", "#c"], reads: [], reasons: [], kind: "text", posts: [text],
});

test("understands how people actually correct a post", () => {
  assert.deepEqual(understand("Don't start with a question, I never do that"), { do: "no-question-opening" });
  assert.deepEqual(understand("Never say \"basically\""), { do: "ban", phrase: "basically" });
  assert.deepEqual(understand("stop saying for free"), { do: "ban", phrase: "for free" });
  assert.deepEqual(understand("Too many hashtags"), { do: "fewer-tags", keep: 2 });
  assert.deepEqual(understand("make it shorter"), { do: "shorter" });
  assert.equal(understand("Make it feel more like autumn"), null);
});

test("a banned phrase takes its sentence with it and leaves lookalikes alone", () => {
  const { piece } = applyChange(post("Move the lamp. Get it for free. Freedom matters."), { do: "ban", phrase: "free" });
  assert.equal((piece as TextPiece).posts[0], "Move the lamp. Freedom matters.");
  assert.equal(applyChange(post("Freedom matters."), { do: "ban", phrase: "free" }).changes.length, 0);
});

test("only an opening question is removed", () => {
  const { piece } = applyChange(post("Why is it flat? Your light is behind you. Want proof?"), { do: "no-question-opening" });
  assert.equal((piece as TextPiece).posts[0], "Your light is behind you. Want proof?");
});

test("a rule is tried on approved work inside its scope only", () => {
  const approved = [post("Why is it flat? Move the lamp."), post("Why? Because.", "x"), post("Move the lamp.")];
  assert.equal(checkRule({ do: "no-question-opening" }, "everywhere", approved).clashes.length, 2);
  assert.deepEqual(checkRule({ do: "no-question-opening" }, ["linkedin"], approved).fits, 1);
});

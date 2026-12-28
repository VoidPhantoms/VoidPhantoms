import test from "node:test";
import assert from "node:assert/strict";
import {
  canRevealResults,
  constantTimeEqual,
  effectiveStatus,
  normalizePollInput,
  validStatusTransition
} from "../../cloudflare/voting-api/src/index.mjs";

const basePoll = {
  status: "active",
  starts_at: "2026-12-20T00:00:00.000Z",
  ends_at: "2027-01-20T00:00:00.000Z",
  visibility: "after_vote"
};

test("poll option count is controlled by the administrator within the supported range", () => {
  const payload = normalizePollInput({
    title: "Community direction",
    question: "Which project should we build next?",
    mode: "single",
    options: [
      { label: "A first idea", color: "#B99AFF" },
      { label: "A second idea", color: "#FFC17E" },
      { label: "A third idea", color: "#91DFC2" }
    ]
  });
  assert.equal(payload.options.length, 3);
  assert.deepEqual(payload.options.map(option => option.color), ["#B99AFF", "#FFC17E", "#91DFC2"]);
});

test("poll option count below two or above twelve is rejected", () => {
  const base = { title: "A valid title", question: "A valid question here", mode: "single" };
  assert.throws(() => normalizePollInput({ ...base, options: [{ label: "Only one", color: "#FFFFFF" }] }));
  assert.throws(() => normalizePollInput({ ...base, options: Array.from({length:13},(_,i)=>({label:"Option "+i,color:"#FFFFFF"})) }));
});

test("duplicate option labels and malformed custom colours are rejected", () => {
  const base = { title: "A valid title", question: "A valid question here", mode: "single" };
  assert.throws(() => normalizePollInput({ ...base, options: [
    { label: "Same", color: "#FFFFFF" },
    { label: "same", color: "#000000" }
  ] }));
  assert.throws(() => normalizePollInput({ ...base, options: [
    { label: "First", color: "red" },
    { label: "Second", color: "#000000" }
  ] }));
});

test("multiple-choice selection limit cannot exceed the option count", () => {
  const base = { title: "A valid title", question: "A valid question here", mode: "multiple", maxSelections: 3 };
  assert.throws(() => normalizePollInput({ ...base, options: [
    { label: "One", color: "#FFFFFF" }, { label: "Two", color: "#000000" }
  ] }));
  assert.equal(normalizePollInput({ ...base, options: [
    { label: "One", color: "#FFFFFF" }, { label: "Two", color: "#000000" }, { label: "Three", color: "#B99AFF" }
  ] }).maxSelections, 3);
});

test("close time must be later than open time", () => {
  assert.throws(() => normalizePollInput({
    title: "A valid title", question: "A valid question here",
    startsAt: "2026-12-30T12:00:00.000Z", endsAt: "2026-12-29T12:00:00.000Z",
    options: [{ label: "One", color: "#FFFFFF" }, { label: "Two", color: "#000000" }]
  }));
});

test("effective poll status honours pause, draft and time boundaries", () => {
  assert.equal(effectiveStatus({ ...basePoll, status: "paused" }, Date.parse("2026-12-28T12:00:00Z")), "paused");
  assert.equal(effectiveStatus({ ...basePoll, starts_at: "2026-12-29T00:00:00Z" }, Date.parse("2026-12-28T12:00:00Z")), "upcoming");
  assert.equal(effectiveStatus({ ...basePoll, ends_at: "2026-12-27T00:00:00Z" }, Date.parse("2026-12-28T12:00:00Z")), "closed");
});

test("results visibility follows the selected publish rule", () => {
  assert.equal(canRevealResults({ ...basePoll, visibility: "after_vote" }, false, Date.parse("2026-12-28T12:00:00Z")), false);
  assert.equal(canRevealResults({ ...basePoll, visibility: "after_vote" }, true, Date.parse("2026-12-28T12:00:00Z")), true);
  assert.equal(canRevealResults({ ...basePoll, visibility: "after_close", ends_at: "2026-12-27T00:00:00Z" }, false, Date.parse("2026-12-28T12:00:00Z")), true);
  assert.equal(canRevealResults({ ...basePoll, visibility: "live" }, false, Date.parse("2026-12-28T12:00:00Z")), true);
});

test("only valid poll status transitions are accepted", () => {
  assert.equal(validStatusTransition("active", "paused"), true);
  assert.equal(validStatusTransition("paused", "active"), true);
  assert.equal(validStatusTransition("draft", "active"), true);
  assert.equal(validStatusTransition("closed", "active"), false);
  assert.equal(validStatusTransition("archived", "active"), false);
});

test("constant-time comparison rejects different values and accepts matching values", () => {
  assert.equal(constantTimeEqual("0123456789", "0123456789"), true);
  assert.equal(constantTimeEqual("0123456789", "0123456780"), false);
  assert.equal(constantTimeEqual("short", "longer"), false);
});
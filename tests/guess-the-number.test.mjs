import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createGame,
  getHintRange,
  submitGuess,
  STARTING_HEARTS
} from "../games/guess-the-number/game.mjs";

test("a new round starts with five hearts and a clean history", () => {
  const game = createGame(42);
  assert.equal(game.secret, 42);
  assert.equal(game.hearts, 5);
  assert.equal(game.guesses.length, 0);
  assert.equal(game.hint, null);
  assert.equal(game.hintUsed, false);
  assert.equal(game.status, "playing");
});

test("the hint returns a containing ten-number range at every boundary", () => {
  const cases = [
    [1, 1, 10], [9, 1, 10], [10, 10, 20], [19, 10, 20],
    [20, 20, 30], [23, 20, 30], [29, 20, 30], [30, 30, 40],
    [99, 90, 100], [100, 90, 100]
  ];

  for (const [secret, low, high] of cases) {
    const range = getHintRange(secret);
    assert.deepEqual(range, { low, high });
    assert.ok(secret >= range.low && secret <= range.high);
  }
});

test("hint generation rejects a secret outside the game range", () => {
  for (const secret of [0, 101, -1, 1.5, NaN]) {
    assert.throws(() => getHintRange(secret), RangeError);
  }
  assert.throws(() => createGame(0), RangeError);
  assert.throws(() => createGame(101), RangeError);
});

test("a wrong guess costs exactly one heart and preserves the original state", () => {
  const original = createGame(42);
  const outcome = submitGuess(original, 20);

  assert.equal(outcome.result.kind, "low");
  assert.equal(outcome.state.hearts, 4);
  assert.deepEqual(outcome.state.guesses, [20]);
  assert.equal(outcome.state.hint, null);
  assert.equal(original.hearts, STARTING_HEARTS);
  assert.deepEqual(original.guesses, []);
});

test("higher and lower feedback compare guesses correctly", () => {
  assert.equal(submitGuess(createGame(42), 10).result.kind, "low");
  assert.equal(submitGuess(createGame(42), 80).result.kind, "high");
});

test("the single range hint unlocks exactly when the third wrong guess leaves two hearts", () => {
  const first = submitGuess(createGame(42), 20);
  assert.equal(first.state.hearts, 4);
  assert.equal(first.result.hintUnlocked, false);
  assert.equal(first.state.hint, null);

  const second = submitGuess(first.state, 60);
  assert.equal(second.state.hearts, 3);
  assert.equal(second.result.hintUnlocked, false);
  assert.equal(second.state.hint, null);

  const third = submitGuess(second.state, 30);
  assert.equal(third.state.hearts, 2);
  assert.equal(third.result.hintUnlocked, true);
  assert.deepEqual(third.state.hint, { low: 40, high: 50 });
  assert.equal(third.state.hintUsed, true);

  const fourth = submitGuess(third.state, 41);
  assert.equal(fourth.state.hearts, 1);
  assert.equal(fourth.result.hintUnlocked, false);
  assert.deepEqual(fourth.state.hint, { low: 40, high: 50 });
});

test("a duplicate guess is rejected without consuming a heart or changing history", () => {
  const first = submitGuess(createGame(42), 20);
  const duplicate = submitGuess(first.state, 20);

  assert.equal(duplicate.result.kind, "duplicate");
  assert.equal(duplicate.state, first.state);
  assert.equal(duplicate.state.hearts, 4);
  assert.deepEqual(duplicate.state.guesses, [20]);
});

test("a correct guess wins without consuming a heart", () => {
  const before = submitGuess(createGame(42), 20).state;
  const result = submitGuess(before, 42);

  assert.equal(result.result.kind, "won");
  assert.equal(result.state.status, "won");
  assert.equal(result.state.hearts, 4);
  assert.deepEqual(result.state.guesses, [20, 42]);
});

test("five unique wrong guesses end the round and reveal no additional heart", () => {
  let state = createGame(42);
  for (const guess of [90, 80, 70, 60]) {
    state = submitGuess(state, guess).state;
  }

  assert.equal(state.hearts, 1);
  const last = submitGuess(state, 50);
  assert.equal(last.result.kind, "lost");
  assert.equal(last.state.status, "lost");
  assert.equal(last.state.hearts, 0);
  assert.deepEqual(last.state.guesses, [90, 80, 70, 60, 50]);

  const afterEnd = submitGuess(last.state, 42);
  assert.equal(afterEnd.result.kind, "finished");
  assert.equal(afterEnd.state, last.state);
});

test("invalid values never consume a heart", () => {
  const game = createGame(42);
  for (const guess of [0, 101, -5, 4.2, NaN, "42", null]) {
    const outcome = submitGuess(game, guess);
    assert.equal(outcome.result.kind, "invalid");
    assert.equal(outcome.state, game);
    assert.equal(outcome.state.hearts, 5);
  }
});

test("random rounds always choose a number from 1 to 100", () => {
  const originalRandom = Math.random;
  try {
    Math.random = () => 0;
    assert.equal(createGame().secret, 1);
    Math.random = () => 0.999999;
    assert.equal(createGame().secret, 100);
  } finally {
    Math.random = originalRandom;
  }
});

test("the page uses a self-contained tap keypad and the portfolio cosmic background", () => {
  const html = readFileSync(new URL("../games/guess-the-number/index.html", import.meta.url), "utf8");
  const app = readFileSync(new URL("../games/guess-the-number/app.js", import.meta.url), "utf8");

  for (let digit = 0; digit <= 9; digit += 1) {
    assert.match(html, new RegExp('data-digit="' + digit + '"'));
  }
  assert.match(html, /id="hint-panel"/);
  assert.match(html, /id="hearts-row"/);
  assert.match(html, /\.\.\/\.\.\/cosmic-bg\.css/);
  assert.match(html, /\.\.\/\.\.\/cosmic-bg\.js/);
  assert.doesNotMatch(html, /<input\b|<textarea\b|<select\b|<form\b|contenteditable\s*=/i);
  assert.doesNotMatch(app, /addEventListener\(\s*["']key(?:down|up|press)["']/i);
  assert.match(app, /submitGuess/);
});

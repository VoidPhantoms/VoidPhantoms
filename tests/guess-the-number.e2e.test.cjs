const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const AxeBuilder = require("@axe-core/playwright").default;

const baseUrl = process.env.GUESS_GAME_URL || "http://127.0.0.1:4174/games/guess-the-number/";
let browser;

test.before(async () => {
  browser = await chromium.launch({ headless: true });
});

test.after(async () => {
  await browser?.close();
});

async function openGame(viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Math.random = () => 0.41;
  });
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#game-panel");
  await page.waitForSelector('[data-digit="1"]');
  return page;
}

async function enterNumber(page, value) {
  for (const digit of String(value)) {
    await page.getByRole("button", { name: "Digit " + digit }).click();
  }
}

async function guess(page, value) {
  const clearButton = page.getByRole("button", { name: "Clear" });
  if (!(await clearButton.isDisabled())) await clearButton.click();
  await enterNumber(page, value);
  await page.getByRole("button", { name: "Guess number" }).click();
}

test("the tap keypad works without a native input or opening a phone keyboard", async () => {
  const page = await openGame({ width: 390, height: 844 });
  try {
    assert.equal(await page.locator("input, textarea, select, form, [contenteditable=true]").count(), 0);
    await page.getByRole("button", { name: "Digit 2" }).click();
    assert.equal(await page.locator("#entry-value").textContent(), "2");
    assert.equal(await page.locator("#entry-value").evaluate(el => document.activeElement === document.querySelector('[data-digit="2"]')), true);
    await page.getByRole("button", { name: "Delete last digit" }).click();
    assert.equal(await page.locator("#entry-value").isHidden(), true);
    await page.getByRole("button", { name: "Digit 0" }).click();
    assert.match(await page.locator("#character-message").textContent(), /Start with a number/);
  } finally {
    await page.context().close();
  }
});


test("Mr Void sits above the play controls and reacts to low, high, hint and winning guesses", async () => {
  const page = await openGame({ width: 390, height: 844 });
  try {
    const mascot = page.locator("#mascot-stage");
    const dialogue = page.locator("#character-message");
    assert.equal(await mascot.isVisible(), true);
    assert.equal(await page.locator(".mascot-name strong").textContent(), "Mr Void");
    assert.equal(await page.locator(".mascot-stage + .hearts-block").count(), 1);
    assert.equal(await mascot.getAttribute("data-mood"), "idle");
    assert.equal(await dialogue.getAttribute("role"), "status");
    assert.equal(await dialogue.getAttribute("aria-live"), "polite");
    assert.match(await dialogue.textContent(), /Ready, explorer/);

    await guess(page, 20);
    assert.equal(await mascot.getAttribute("data-mood"), "low");
    assert.match(await dialogue.textContent(), /Too low.*higher/i);
    assert.equal(await mascot.locator("svg").isVisible(), true);
    assert.equal(await mascot.locator("svg").evaluate(el => getComputedStyle(el).animationName), "nova-reaction");

    await guess(page, 60);
    assert.equal(await mascot.getAttribute("data-mood"), "high");
    assert.match(await dialogue.textContent(), /Too high.*lower/i);

    await guess(page, 30);
    assert.equal(await mascot.getAttribute("data-mood"), "hint");
    assert.match(await dialogue.textContent(), /between 40 and 50/i);

    await guess(page, 41);
    assert.equal(await mascot.getAttribute("data-mood"), "low");
    await guess(page, 42);
    assert.equal(await mascot.getAttribute("data-mood"), "win");
    assert.match(await dialogue.textContent(), /You got it.*42/);
  } finally {
    await page.context().close();
  }
});

test("wrong guesses cost one heart, duplicates cost none, and the one hint arrives at two hearts", async () => {
  const page = await openGame();
  try {
    await guess(page, 20);
    assert.equal(await page.locator("#heart-count").textContent(), "4 hearts left");
    assert.match(await page.locator("#character-message").textContent(), /Too low/);

    await guess(page, 20);
    assert.equal(await page.locator("#heart-count").textContent(), "4 hearts left");
    assert.match(await page.locator("#character-message").textContent(), /already tried 20/);
    assert.equal(await page.locator("#mascot-stage").getAttribute("data-mood"), "duplicate");
    assert.equal(await page.locator("#mascot-stage svg").evaluate(el => getComputedStyle(el).animationName), "nova-reaction");

    await guess(page, 60);
    assert.equal(await page.locator("#heart-count").textContent(), "3 hearts left");
    assert.equal(await page.locator("#hint-panel").isHidden(), true);

    await guess(page, 30);
    assert.equal(await page.locator("#heart-count").textContent(), "2 hearts left");
    assert.equal(await page.locator("#hint-panel").isVisible(), true);
    assert.equal(await page.locator("#hint-range").textContent(), "Your number is in the range 40–50.");

    await guess(page, 41);
    assert.equal(await page.locator("#heart-count").textContent(), "1 heart left");
    assert.equal(await page.locator("#hint-panel").isVisible(), true);

    await guess(page, 42);
    assert.equal(await page.locator("#result-panel").isVisible(), true);
    assert.equal(await page.locator("#result-title").textContent(), "You found it!");
    assert.match(await page.locator("#result-message").textContent(), /42/);
    assert.equal(await page.locator("#heart-count").textContent(), "1 heart left");
  } finally {
    await page.context().close();
  }
});

test("five wrong guesses end the round and a new game restores every round state", async () => {
  const page = await openGame();
  try {
    for (const value of [99, 98, 97, 96, 95]) await guess(page, value);
    assert.equal(await page.locator("#heart-count").textContent(), "0 hearts left");
    assert.equal(await page.locator("#result-panel").isVisible(), true);
    assert.match(await page.locator("#result-message").textContent(), /42/);
    assert.equal(await page.locator("#mascot-stage").getAttribute("data-mood"), "lost");
    assert.equal(await page.getByRole("button", { name: "Digit 1" }).isDisabled(), true);

    await page.getByRole("button", { name: "Start a new game" }).click();
    assert.equal(await page.locator("#heart-count").textContent(), "5 hearts left");
    assert.equal(await page.locator("#guess-count").textContent(), "0");
    assert.equal(await page.locator("#hint-panel").isHidden(), true);
    assert.equal(await page.locator("#result-panel").isHidden(), true);
    assert.equal(await page.locator("#mascot-stage").getAttribute("data-mood"), "idle");
    assert.equal(await page.locator("#entry-placeholder").isVisible(), true);
    assert.equal(await page.getByRole("button", { name: "Digit 1" }).isDisabled(), false);
  } finally {
    await page.context().close();
  }
});

test("100 is accepted while values above 100 cannot be entered", async () => {
  const page = await openGame();
  try {
    await enterNumber(page, 100);
    assert.equal(await page.locator("#entry-value").textContent(), "100");
    await page.getByRole("button", { name: "Guess number" }).click();
    assert.equal(await page.locator("#heart-count").textContent(), "4 hearts left");

    await enterNumber(page, 99);
    await page.getByRole("button", { name: "Digit 9" }).click();
    assert.equal(await page.locator("#entry-value").textContent(), "99");
    assert.match(await page.locator("#character-message").textContent(), /largest number is 100/);
  } finally {
    await page.context().close();
  }
});

test("phone, tablet and desktop widths do not create horizontal overflow", async () => {
  const page = await openGame({ width: 360, height: 800 });
  try {
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const metrics = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth
      }));
      assert.ok(metrics.page <= metrics.viewport + 1, "horizontal overflow at " + width + "px: " + JSON.stringify(metrics));
    }
  } finally {
    await page.context().close();
  }
});

test("game UI has no serious or critical automated accessibility violations", async () => {
  const page = await openGame();
  try {
    const results = await new AxeBuilder({ page }).analyze();
    const severe = results.violations.filter(item => item.impact === "serious" || item.impact === "critical");
    assert.deepEqual(severe.map(item => ({ id: item.id, impact: item.impact, nodes: item.nodes.length })), []);
  } finally {
    await page.context().close();
  }
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const target = process.env.VOTING_URL || "http://127.0.0.1:4174/games/voting/";

test("Mr Void is visibly rendered as the voting question host across viewport sizes", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
    await page.route("https://cdn.jsdelivr.net/**", route => route.abort());
    await page.goto(target, { waitUntil: "domcontentloaded" });
    const mascot = page.locator(".question-mascot-art .mascot-svg");
    await mascot.waitFor({ state: "visible" });

    assert.equal(await mascot.locator("title").textContent(), "Mr Void the number scout");
    assert.equal(await page.locator(".question-speaker").textContent(), "MR VOID ASKS");
    assert.equal(await page.locator(".mascot-body").count(), 1);
    assert.equal(await page.locator(".mascot-arm-left").count(), 1);
    assert.equal(await page.locator(".mascot-arm-right").count(), 1);

    for (const width of [320, 360, 390, 768, 1365]) {
      await page.setViewportSize({ width, height: 900 });
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
        mascot: document.querySelector(".question-mascot-art").getBoundingClientRect().width,
        bubble: document.querySelector(".question-bubble").getBoundingClientRect().width
      }));
      assert.ok(dimensions.content <= dimensions.viewport + 1, "No horizontal overflow at " + width + "px");
      assert.ok(dimensions.mascot > 0, "Mascot stays visible at " + width + "px");
      assert.ok(dimensions.bubble > 0, "Question bubble stays visible at " + width + "px");
    }

    await page.emulateMedia({ reducedMotion: "reduce" });
    const animation = await page.locator(".mascot-body").evaluate(node => getComputedStyle(node).animationName);
    assert.equal(animation, "none", "reduced-motion preference disables mascot motion");
  } finally {
    await browser.close();
  }
});

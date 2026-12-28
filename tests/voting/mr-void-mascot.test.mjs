import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("voting embeds the exact Guess the Number Mr Void artwork", async () => {
  const game = await read("games/guess-the-number/index.html");
  const voting = await read("games/voting/voting.js");
  const start = game.indexOf('<svg class="mascot-svg"');
  const end = game.indexOf("</svg>", start) + "</svg>".length;
  assert.ok(start >= 0 && end > start, "source Mr Void SVG must exist");
  const sourceSvg = game.slice(start, end);
  const expected = sourceSvg
    .replaceAll("nova-svg-title", "mr-void-voting-title")
    .replaceAll("nova-svg-desc", "mr-void-voting-desc")
    .replaceAll("nova-hood", "mr-void-voting-hood")
    .replaceAll("nova-suit", "mr-void-voting-suit")
    .replaceAll("nova-scarf", "mr-void-voting-scarf")
    .replace(
      "Mr Void is a small lavender space explorer who points, celebrates and reacts as you guess.",
      "Mr Void is a lavender space explorer who presents the community question."
    );
  const match = voting.match(/const MR_VOID_VOTING_SVG = ("(?:\\.|[^"\\])*");/s);
  assert.ok(match, "voting must embed the reusable Mr Void SVG");
  assert.equal(JSON.parse(match[1]), expected, "SVG geometry and artwork must match the game source exactly");
});

test("Mr Void is the visible question host, not the calculator's CSS robot", async () => {
  const [voting, html, css] = await Promise.all([
    read("games/voting/voting.js"),
    read("games/voting/index.html"),
    read("games/voting/voting.css")
  ]);
  assert.match(voting, /MR VOID ASKS/);
  assert.match(voting, /class="question-mascot-art"/);
  assert.match(voting, /data-mood="hint"/);
  assert.doesNotMatch(voting, /vp-ai-mascot/);
  assert.doesNotMatch(html, /scientific-calculator\/assistant\.css/);
  assert.doesNotMatch(html, /vp-ai-mascot/);
  assert.doesNotMatch(css, /\.question-guide\s+\.vp-ai-mark/);
});

test("the copied character keeps the original presentation pose and motion", async () => {
  const voting = await read("games/voting/voting.js");
  const css = await read("games/voting/voting.css");
  assert.match(voting, /<g class=\\?"mascot-head\\?"/);
  assert.match(voting, /mascot-arm-left/);
  assert.match(voting, /mascot-arm-right/);
  assert.match(css, /question-guide\[data-mood="hint"\]\s+\.mascot-eye-happy/);
  assert.match(css, /@keyframes nova-float/);
  assert.match(css, /@keyframes nova-reaction/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test("the admin code is not exposed in voting client files", async () => {
  const [html, js, css] = await Promise.all([
    read("games/voting/index.html"),
    read("games/voting/voting.js"),
    read("games/voting/voting.css")
  ]);
  for (const content of [html, js, css]) assert.doesNotMatch(content, /B7VOIDPLACY/);
});

test("browser admin sessions remain memory-only", async () => {
  const voting = await read("games/voting/voting.js");
  assert.match(voting, /let adminToken = null/);
  assert.match(voting, /adminToken = result\.token/);
  assert.match(voting, /adminToken = null/);
  assert.doesNotMatch(voting, /localStorage\.(?:setItem|getItem)\([^)]*adminToken/i);
  assert.doesNotMatch(voting, /sessionStorage\.(?:setItem|getItem)\([^)]*adminToken/i);
});

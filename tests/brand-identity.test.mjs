import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../brand-identity.css", import.meta.url), "utf8");

test("portfolio loads the Sora signature font and isolated identity stylesheet", () => {
  assert.match(html, /family=Sora:wght@500;600;700;800/);
  assert.match(html, /brand-identity\.css\?v=20261227-signature-v1/);
});

test("header wordmark keeps the original accessible VoidPhantoms name and logo asset", () => {
  assert.match(html, /class="brand"[^>]*aria-label="VoidPhantoms home"/);
  assert.match(html, /class="brand-name" aria-label="VoidPhantoms"/);
  assert.match(html, /class="brand-word-primary"[^>]*>VOID<\/span>/);
  assert.match(html, /class="brand-word-secondary"[^>]*>PHANTOMS<\/span>/);
  assert.match(html, /assets\/voidphantoms-original-logo\.svg/);
});

test("hero profile identity uses the same signature without changing its supporting copy", () => {
  assert.match(html, /class="identity-wordmark" aria-label="VoidPhantoms"/);
  assert.match(html, /Building, learning, shipping\./);
  assert.match(html, /github\.com\/VoidPhantoms/);
});

test("signature styles are scoped to brand and identity elements", () => {
  assert.match(css, /\.brand-word-primary/);
  assert.match(css, /\.brand-word-secondary/);
  assert.match(css, /\.identity-wordmark/);
  assert.doesNotMatch(css, /#cosmic-background|\.vp-ai-|\.prime-game-|\.scene-frame/);
});

test("signature styles include compact mobile rules and visible keyboard focus", () => {
  assert.match(css, /@media\s*\(max-width:\s*420px\)/);
  assert.match(css, /\.brand:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

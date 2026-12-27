import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const styles=readFileSync(new URL("../styles.css",import.meta.url),"utf8");
const prime=readFileSync(new URL("../prime.css",import.meta.url),"utf8");

const heroStart=html.indexOf('<div class="hero-actions">');
const heroEnd=html.indexOf("</div>",heroStart);
const heroActions=html.slice(heroStart,heroEnd);

test("hero keeps Tic-Tac-Toe and adds both requested destinations",()=>{
  assert.match(heroActions,/href="games\/tic-tac-toe\/"/);
  assert.match(heroActions,/href="https:\/\/voidphantoms\.github\.io\/VoidPhantoms\/liquid\/"/);
  assert.match(heroActions,/href="https:\/\/voidphantoms\.github\.io\/AETHER-DRIFT\/"/);
});

test("both new shortcuts reuse the existing arcade button design",()=>{
  assert.match(heroActions,/class="button button-arcade" href="https:\/\/voidphantoms\.github\.io\/VoidPhantoms\/liquid\/" aria-label="Open VoidPhantoms Liquid Canvas"/);
  assert.match(heroActions,/class="button button-arcade" href="https:\/\/voidphantoms\.github\.io\/AETHER-DRIFT\/" aria-label="Play AETHER-DRIFT"/);
  assert.match(prime,/\.button-arcade\{/);
});

test("hero shortcuts have accessible labels and remain same-tab links",()=>{
  assert.match(heroActions,/aria-label="Open VoidPhantoms Liquid Canvas"/);
  assert.match(heroActions,/aria-label="Play AETHER-DRIFT"/);
  assert.doesNotMatch(heroActions,/target="_blank"/);
});

test("hero action row wraps on smaller screens and buttons become full-width on narrow phones",()=>{
  assert.match(styles,/\.hero-actions\{display:flex;flex-wrap:wrap/);
  assert.match(styles,/@media\(max-width:390px\)\{[^}]*\.hero-actions \.button\{width:100%\}/);
});

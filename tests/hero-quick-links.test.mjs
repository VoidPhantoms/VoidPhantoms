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
  const liquid=heroActions.match(/<a\\b[^>]*href="https:\\/\\/voidphantoms\\.github\\.io\\/VoidPhantoms\\/liquid\\/"[^>]*>[\\s\\S]*?<\\/a>/)?.[0] || "";
  const drift=heroActions.match(/<a\\b[^>]*href="https:\\/\\/voidphantoms\\.github\\.io\\/AETHER-DRIFT\\/"[^>]*>[\\s\\S]*?<\\/a>/)?.[0] || "";
  assert.match(liquid,/aria-label="Open VoidPhantoms Liquid Canvas"/);
  assert.match(drift,/aria-label="Play AETHER-DRIFT"/);
  assert.doesNotMatch(liquid,/target="_blank"/);
  assert.doesNotMatch(drift,/target="_blank"/);
});

test("hero action row wraps on smaller screens and buttons become full-width on narrow phones",()=>{
  assert.ok(styles.includes(".hero-actions{display:flex;flex-wrap:wrap"),"hero actions must wrap");
  assert.ok(styles.includes("@media(max-width:390px)"),"narrow phone breakpoint must exist");
  assert.ok(styles.includes(".hero-actions .button{width:100%}"),"buttons must fill narrow phone width");
});

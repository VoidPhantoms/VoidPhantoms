import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const styles=readFileSync(new URL("../styles.css",import.meta.url),"utf8");
const prime=readFileSync(new URL("../prime.css",import.meta.url),"utf8");

const heroStart=html.indexOf('<div class="hero-actions">');
const heroEnd=html.indexOf("</div>",heroStart);
const heroActions=html.slice(heroStart,heroEnd);

test("hero retains existing Tic-Tac-Toe and project shortcuts",()=>{
  assert.match(heroActions,/href="games\/tic-tac-toe\/"/);
  assert.match(heroActions,/href="https:\/\/voidphantoms\.github\.io\/VoidPhantoms\/liquid\/"/);
  assert.match(heroActions,/href="https:\/\/voidphantoms\.github\.io\/AETHER-DRIFT\/"/);
});


test("Community Space leads and Explore selected work follows Play AETHER-DRIFT",()=>{
  const community=heroActions.indexOf('href="games/voting/"');
  const drift=heroActions.indexOf('href="https://voidphantoms.github.io/AETHER-DRIFT/"');
  const explore=heroActions.indexOf('href="#work"');
  assert.ok(community>=0 && drift>=0 && explore>=0);
  assert.ok(community<drift,"Community Space should appear first");
  assert.ok(explore>drift,"Explore selected work must follow Play AETHER-DRIFT");
  assert.equal((heroActions.match(/href="#work"/g)||[]).length,1);
});

test("Community Space is an accessible same-tab link to the existing voting page",()=>{
  const href='href="games/voting/"';
  const start=heroActions.lastIndexOf("<a ",heroActions.indexOf(href));
  const end=heroActions.indexOf("</a>",start)+4;
  const link=heroActions.slice(start,end);
  assert.ok(link.includes('aria-label="Open VoidPhantoms Community Space"'));
  assert.ok(!link.includes('target="_blank"'));
});

test("both new shortcuts reuse the existing arcade button design",()=>{
  assert.match(heroActions,/class="button button-arcade" href="https:\/\/voidphantoms\.github\.io\/VoidPhantoms\/liquid\/" aria-label="Open VoidPhantoms Liquid Canvas"/);
  assert.match(heroActions,/class="button button-arcade" href="https:\/\/voidphantoms\.github\.io\/AETHER-DRIFT\/" aria-label="Play AETHER-DRIFT"/);
  assert.match(prime,/\.button-arcade\{/);
});

test("hero shortcuts have accessible labels and remain same-tab links",()=>{
  const liquidHref='href="https://voidphantoms.github.io/VoidPhantoms/liquid/"';
  const driftHref='href="https://voidphantoms.github.io/AETHER-DRIFT/"';
  const liquidStart=heroActions.lastIndexOf("<a ",heroActions.indexOf(liquidHref));
  const driftStart=heroActions.lastIndexOf("<a ",heroActions.indexOf(driftHref));
  const liquidEnd=heroActions.indexOf("</a>",liquidStart)+4;
  const driftEnd=heroActions.indexOf("</a>",driftStart)+4;
  const liquid=heroActions.slice(liquidStart,liquidEnd);
  const drift=heroActions.slice(driftStart,driftEnd);
  assert.ok(liquid.includes('aria-label="Open VoidPhantoms Liquid Canvas"'));
  assert.ok(drift.includes('aria-label="Play AETHER-DRIFT"'));
  assert.ok(!liquid.includes('target="_blank"'));
  assert.ok(!drift.includes('target="_blank"'));
});

test("hero action row wraps on smaller screens and buttons become full-width on narrow phones",()=>{
  assert.ok(styles.includes(".hero-actions{display:flex;flex-wrap:wrap"),"hero actions must wrap");
  assert.ok(styles.includes("@media(max-width:390px)"),"narrow phone breakpoint must exist");
  assert.ok(styles.includes(".hero-actions .button{width:100%}"),"buttons must fill narrow phone width");
});


test("Guess the Number is a first-class hero shortcut using the existing arcade button style", () => {
  assert.match(heroActions, /class="button button-arcade" href="games\/guess-the-number\/" aria-label="Play VoidPhantoms Guess the Number"/);
  assert.match(heroActions, /Guess the Number/);
  assert.match(prime, /\.button-arcade\{/);
});

test("Guess the Number is available from navigation and the mini-arcade", () => {
  assert.match(html, /<a class="nav-link" href="games\/guess-the-number\/">Guess Number<\/a>/);
  assert.match(html, /<a href="games\/guess-the-number\/">Guess the Number<\/a>/);
  assert.match(html, /class="prime-arcade-launch" href="games\/guess-the-number\/"/);
  assert.match(html, /class="living-site-row" href="https:\/\/voidphantoms\.github\.io\/VoidPhantoms\/games\/guess-the-number\/"/);
});

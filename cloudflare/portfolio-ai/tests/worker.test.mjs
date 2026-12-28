
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "../src/index.mjs";

const origin = "https://voidphantoms.github.io";

function makeEnv(options = {}) {
  const calls = [];
  const env = {
    CHAT_LIMITER: {
      limit: async ({ key }) => {
        calls.push({ type: "limit", key });
        return { success: options.rateAllowed !== false };
      }
    },
    AI: {
      run: async (model, input) => {
        calls.push({ type: "ai", model, input });
        if (options.aiError) throw new Error("simulated inference failure");
        if (options.result) return options.result;
        return { response: options.answer || "A grounded portfolio answer." };
      }
    }
  };
  return { env, calls };
}


async function withFetchStub(stub, callback) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = stub;
  try {
    return await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function frankfurterResponse(base, quote, rate, date = "2026-12-28", status = 200) {
  return new Response(JSON.stringify({ date, base, quote, rate }), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function chatRequest(body, headers = {}) {
  return new Request("https://worker.example/chat", {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "CF-Connecting-IP": "203.0.113.10",
      ...headers
    },
    body
  });
}

test("health endpoint reports the configured model and allows the portfolio origin", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://worker.example/health", {
    headers: { Origin: origin }
  }), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.model, "@cf/google/gemma-4-26b-a4b-it");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("CORS preflight is restricted to the portfolio origin", async () => {
  const { env } = makeEnv();
  const allowed = await worker.fetch(new Request("https://worker.example/chat", {
    method: "OPTIONS", headers: { Origin: origin }
  }), env);
  const denied = await worker.fetch(new Request("https://worker.example/chat", {
    method: "OPTIONS", headers: { Origin: "https://example.com" }
  }), env);
  assert.equal(allowed.status, 204);
  assert.equal(denied.status, 403);
});

test("chat rejects requests from other origins before inference", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [{ role: "user", content: "Hello" }]
  }), { Origin: "https://example.com" }), env);
  assert.equal(response.status, 403);
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("chat rejects malformed JSON", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(chatRequest("{not-json"), env);
  assert.equal(response.status, 400);
});

test("chat rejects messages outside the accepted size", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [{ role: "user", content: "x".repeat(1201) }]
  })), env);
  assert.equal(response.status, 400);
});

test("chat enforces the per-IP rate limit before invoking AI", async () => {
  const { env, calls } = makeEnv({ rateAllowed: false });
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [{ role: "user", content: "Hello" }]
  })), env);
  assert.equal(response.status, 429);
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("valid chat calls the selected Gemma model and returns the answer", async () => {
  const { env, calls } = makeEnv({ answer: "The portfolio explores interactive software." });
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [{ role: "user", content: "What does this portfolio explore?" }]
  })), env);
  const body = await response.json();
  const inference = calls.find((call) => call.type === "ai");
  assert.equal(response.status, 200);
  assert.equal(body.answer, "The portfolio explores interactive software.");
  assert.equal(inference.model, "@cf/google/gemma-4-26b-a4b-it");
  assert.equal(inference.input.messages[0].role, "system");
  assert.equal(inference.input.messages[1].role, "user");
  assert.equal(inference.input.max_completion_tokens, 112);
  const systemPrompt = inference.input.messages[0].content;
  assert.match(systemPrompt, /STRICT RESPONSE STYLE/);
  assert.match(systemPrompt, /one direct sentence with no more than 32 words/);
  assert.match(systemPrompt, /at most three brief bullets/);
  assert.match(systemPrompt, /Do not add greetings, filler/);
  assert.match(systemPrompt, /ask one short clarification question/);
  assert.match(systemPrompt, /TYPO-TOLERANT INTERPRETATION/);
  assert.match(systemPrompt, /silently correct obvious misspellings/);
  assert.match(systemPrompt, /Use recent conversation context/);
});

test("AI output is compacted to the 40-word response ceiling", async () => {
  const longAnswer = Array.from({ length: 60 }, (_, index) => "word" + (index + 1)).join(" ") + ".";
  const { env } = makeEnv({ answer: longAnswer });
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [{ role: "user", content: "Explain this briefly." }]
  })), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.answer.trim().split(/\\s+/u).length, 40);
  assert.match(body.answer, /…$/u);
});

test("obvious currency misspellings are corrected without invoking AI", async () => {
  const { env, calls } = makeEnv();
  await withFetchStub(async (url) => {
    assert.equal(String(url), "https://api.frankfurter.dev/v2/rate/usd/inr");
    return frankfurterResponse("USD", "INR", 90, "2026-12-28");
  }, async () => {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      messages: [{ role: "user", content: "Convert 100 dollers to rupe" }]
    })), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.match(body.answer, /100 USD/);
    assert.match(body.answer, /9,000 INR/);
    assert.match(body.answer, /Rate date: 2026-12-28/);
  });
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("general questions with obvious typos are passed intact with correction guidance", async () => {
  const { env, calls } = makeEnv({ answer: "The portfolio builds interactive software." });
  const originalQuestion = "Wat dose VoidPhantoms bild?";
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [{ role: "user", content: originalQuestion }]
  })), env);
  const body = await response.json();
  const inference = calls.find((call) => call.type === "ai");
  assert.equal(response.status, 200);
  assert.equal(body.answer, "The portfolio builds interactive software.");
  assert.equal(inference.input.messages[1].content, originalQuestion);
  assert.match(inference.input.messages[0].content, /silently correct obvious misspellings/);
});

test("Gemma 4 chat-completion choices content is returned to the visitor", async () => {
  const { env } = makeEnv({
    result: {
      choices: [{ message: { role: "assistant", content: "Hello from Gemma 4." } }]
    }
  });
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [{ role: "user", content: "Hello" }]
  })), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.answer, "Hello from Gemma 4.");
});


test("currency conversion parses a prefixed dollar amount and uses the dated Frankfurter rate", async () => {
  const { env, calls } = makeEnv();
  await withFetchStub(async (url, options) => {
    assert.equal(String(url), "https://api.frankfurter.dev/v2/rate/usd/inr");
    assert.equal(options.method, "GET");
    assert.equal(options.cf.cacheTtl, 900);
    return frankfurterResponse("USD", "INR", 90, "2026-12-28");
  }, async () => {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      messages: [
        { role: "user", content: "Hello" },
        { role: "assistant", content: "Hello!" },
        { role: "user", content: "Convert $250 to INR" }
      ]
    })), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.match(body.answer, /250 USD/);
    assert.match(body.answer, /22,500 INR/);
    assert.match(body.answer, /Rate: 1 USD = 90 INR/);
    assert.match(body.answer, /Rate date: 2026-12-28/);
    assert.match(body.answer, /reference rate/i);
  });
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("currency conversion understands rupee symbols and Indian digit grouping", async () => {
  const { env, calls } = makeEnv();
  await withFetchStub(async (url) => {
    assert.equal(String(url), "https://api.frankfurter.dev/v2/rate/inr/usd");
    return frankfurterResponse("INR", "USD", 0.011, "2026-12-27");
  }, async () => {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      messages: [{ role: "user", content: "₹1,00,000 in USD?" }]
    })), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.match(body.answer, /1,00,000 INR/);
    assert.match(body.answer, /1,100 USD/);
    assert.match(body.answer, /Rate date: 2026-12-27/);
  });
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("currency conversion resolves named currencies", async () => {
  const { env, calls } = makeEnv();
  await withFetchStub(async (url) => {
    assert.equal(String(url), "https://api.frankfurter.dev/v2/rate/eur/jpy");
    return frankfurterResponse("EUR", "JPY", 160.5, "2026-12-26");
  }, async () => {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      messages: [{ role: "user", content: "Convert 100 euros to Japanese yen" }]
    })), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.match(body.answer, /100 EUR/);
    assert.match(body.answer, /16,050 JPY/);
  });
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("a currency-pair-only question returns the rate for one unit", async () => {
  const { env, calls } = makeEnv();
  await withFetchStub(async (url) => {
    assert.equal(String(url), "https://api.frankfurter.dev/v2/rate/usd/inr");
    return frankfurterResponse("USD", "INR", 90, "2026-12-28");
  }, async () => {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      messages: [{ role: "user", content: "What is the USD to INR exchange rate today?" }]
    })), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.match(body.answer, /1 USD = 90 INR/);
  });
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("same-currency conversion returns identity without calling the external rate API", async () => {
  const { env, calls } = makeEnv();
  await withFetchStub(async () => {
    throw new Error("same-currency conversion should not fetch");
  }, async () => {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      messages: [{ role: "user", content: "Convert 50 USD to USD" }]
    })), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.match(body.answer, /50 USD = 50 USD/);
  });
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("non-conversion currency discussion continues through the existing AI model", async () => {
  const { env, calls } = makeEnv({ answer: "USD and INR are currency codes." });
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [{ role: "user", content: "What do USD and INR stand for?" }]
  })), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.answer, "USD and INR are currency codes.");
  assert.equal(calls.some((call) => call.type === "ai"), true);
});

test("unsupported currency pairs return a clear response without calling the AI", async () => {
  const { env, calls } = makeEnv();
  await withFetchStub(async () => new Response(JSON.stringify({
    status: 404, message: "rate not found"
  }), { status: 404, headers: { "Content-Type": "application/json" } }), async () => {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      messages: [{ role: "user", content: "100 XYZ to ABC" }]
    })), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.match(body.answer, /couldn't find a published reference rate/i);
  });
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("currency source failures return a safe error and never call the AI model", async () => {
  const { env, calls } = makeEnv();
  await withFetchStub(async () => {
    throw new Error("private upstream failure detail");
  }, async () => {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      messages: [{ role: "user", content: "Convert 25 GBP to INR" }]
    })), env);
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.match(body.error, /exchange-rate source is temporarily unavailable/i);
    assert.equal(JSON.stringify(body).includes("private upstream failure detail"), false);
  });
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("currency lookup obeys the existing per-IP limiter before making an upstream request", async () => {
  const { env, calls } = makeEnv({ rateAllowed: false });
  let fetchCount = 0;
  await withFetchStub(async () => {
    fetchCount++;
    return frankfurterResponse("USD", "INR", 90);
  }, async () => {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      messages: [{ role: "user", content: "100 USD to INR" }]
    })), env);
    assert.equal(response.status, 429);
  });
  assert.equal(fetchCount, 0);
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("invalid provider payloads are rejected instead of producing a guessed conversion", async () => {
  const { env, calls } = makeEnv();
  await withFetchStub(async () => frankfurterResponse("EUR", "INR", 90, "not-a-date"), async () => {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      messages: [{ role: "user", content: "Convert 25 USD to INR" }]
    })), env);
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.match(body.error, /exchange-rate source/i);
  });
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("unknown routes return 404 without calling inference", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://worker.example/nope", {
    headers: { Origin: origin }
  }), env);
  assert.equal(response.status, 404);
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

 
test("chat rejects a conversation that ends with an assistant message", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi there" }
    ]
  })), env);
  assert.equal(response.status, 400);
  assert.equal(calls.some((call) => call.type === "ai"), false);
});

test("chat rejects a payload larger than the byte cap", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [{ role: "user", content: "x".repeat(13000) }]
  })), env);
  assert.equal(response.status, 413);
});

test("chat reports inference failures without exposing exception details", async () => {
  const { env } = makeEnv({ aiError: true });
  const response = await worker.fetch(chatRequest(JSON.stringify({
    messages: [{ role: "user", content: "Hello" }]
  })), env);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.match(body.error, /temporarily unavailable/);
  assert.equal(JSON.stringify(body).includes("simulated inference failure"), false);
});

test("Mr Void's portfolio replies have larger high-contrast type and concise onboarding", async () => {
  const [assistantCss, assistantScript, portfolioHtml] = await Promise.all([
    readFile(new URL("../../../assistant-mr-void.css", import.meta.url), "utf8"),
    readFile(new URL("../../../assistant.js", import.meta.url), "utf8"),
    readFile(new URL("../../../index.html", import.meta.url), "utf8")
  ]);
  assert.match(assistantCss, /\\.vp-ai-message:not\\(\\.is-user\\):not\\(\\.is-error\\)/);
  assert.match(assistantCss, /font-size:\\s*15px/);
  assert.match(assistantCss, /color:\\s*#fffaff/i);
  assert.match(assistantScript, /I’m Mr Void\\. Ask me about the portfolio, its projects, or anything else\\./);
  assert.match(portfolioHtml, /assistant-mr-void\\.css\\?v=20261228-mr-void-v2/);
  assert.match(portfolioHtml, /Ask about projects, tech, or anything else/);
  assert.match(portfolioHtml, /placeholder="Ask anything…"/);
});

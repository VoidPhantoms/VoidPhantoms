
import test from "node:test";
import assert from "node:assert/strict";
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
  assert.equal(inference.input.max_completion_tokens, 360);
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

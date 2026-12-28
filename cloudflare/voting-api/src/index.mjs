const encoder = new TextEncoder();
const IDLE_SESSION_MS = 20 * 60 * 1000;
const ABSOLUTE_SESSION_MS = 2 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LOCK_MS = 30 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;

export function effectiveStatus(poll, now = Date.now()) {
  const stored = String(poll.status || "draft");
  if (["draft", "paused", "closed", "archived"].includes(stored)) return stored;
  const startsAt = poll.starts_at ?? poll.startsAt;
  const endsAt = poll.ends_at ?? poll.endsAt;
  const start = startsAt ? new Date(startsAt).getTime() : 0;
  const end = endsAt ? new Date(endsAt).getTime() : Infinity;
  if (Number.isFinite(start) && now < start) return "upcoming";
  if (Number.isFinite(end) && now >= end) return "closed";
  return "active";
}

export function canRevealResults(poll, hasVoted = false, now = Date.now()) {
  const status = effectiveStatus(poll, now);
  if (poll.visibility === "live") return true;
  if (["closed", "archived"].includes(status)) return true;
  return poll.visibility === "after_vote" && Boolean(hasVoted);
}

export function validStatusTransition(current, next) {
  const transitions = {
    active: ["paused", "closed"],
    paused: ["active", "closed"],
    upcoming: ["paused", "closed"],
    draft: ["active"],
    closed: ["archived"],
    archived: []
  };
  return Boolean(transitions[current]?.includes(next));
}

export function constantTimeEqual(left, right) {
  const a = typeof left === "string" ? encoder.encode(left) : left;
  const b = typeof right === "string" ? encoder.encode(right) : right;
  const length = Math.max(a.length, b.length);
  let difference = a.length ^ b.length;
  for (let i = 0; i < length; i += 1) difference |= (a[i] || 0) ^ (b[i] || 0);
  return difference === 0;
}

export function normalizePollInput(input, now = Date.now()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("The poll payload is invalid.");
  const title = String(input.title || "").trim();
  const question = String(input.question || "").trim();
  const description = String(input.description || "").trim();
  const mode = input.mode === "multiple" ? "multiple" : "single";
  const rawOptions = Array.isArray(input.options) ? input.options : [];
  if (title.length < 3 || title.length > 80) throw new TypeError("The title must be 3–80 characters.");
  if (question.length < 8 || question.length > 240) throw new TypeError("The question must be 8–240 characters.");
  if (description.length > 400) throw new TypeError("The description is too long.");
  if (rawOptions.length < 2 || rawOptions.length > 12) throw new TypeError("A poll needs 2–12 options.");

  const options = rawOptions.map((item) => {
    const label = String(item?.label || "").trim();
    const color = String(item?.color || "").trim().toUpperCase();
    if (!label || label.length > 90) throw new TypeError("Each option needs a label up to 90 characters.");
    if (!/^#[0-9A-F]{6}$/.test(color)) throw new TypeError("Every option needs a valid six-digit colour.");
    return { label, color };
  });
  if (new Set(options.map((option) => option.label.toLocaleLowerCase())).size !== options.length) {
    throw new TypeError("Answer options must be unique.");
  }

  const startsAt = input.startsAt ? new Date(input.startsAt) : new Date(now);
  const endsAt = input.endsAt ? new Date(input.endsAt) : null;
  if (Number.isNaN(startsAt.getTime())) throw new TypeError("Choose a valid opening time.");
  if (endsAt && Number.isNaN(endsAt.getTime())) throw new TypeError("Choose a valid closing time.");
  if (endsAt && endsAt.getTime() <= startsAt.getTime()) throw new TypeError("The closing time must be after the opening time.");

  const maxSelections = mode === "multiple" ? Number(input.maxSelections || 2) : 1;
  if (!Number.isInteger(maxSelections) || maxSelections < 1 || maxSelections > options.length) {
    throw new TypeError("The selection limit must fit the available options.");
  }
  return {
    title, question, description, mode, maxSelections,
    status: input.publication === "draft" ? "draft" : "active",
    startsAt: startsAt.toISOString(),
    endsAt: endsAt ? endsAt.toISOString() : null,
    visibility: ["live", "after_vote", "after_close"].includes(input.visibility) ? input.visibility : "live",
    options
  };
}

function hex(bytes) {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}
async function sha256(value) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}
async function hmac(secret, value) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}
function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, "0")).join("");
}
function allowedOrigin(origin, env) {
  if (!origin) return true;
  if (origin === (env.ALLOWED_ORIGIN || "https://voidphantoms.github.io")) return true;
  return env.ENVIRONMENT === "development" && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
function response(request, env, payload, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-site",
    ...extraHeaders
  });
  const origin = request.headers.get("Origin");
  if (origin && allowedOrigin(origin, env)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  return new Response(JSON.stringify(payload), { status, headers });
}
function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  if (!allowedOrigin(origin, env)) return null;
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Voter-Key",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  });
  if (origin) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}
async function readJson(request) {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 48_000) throw new TypeError("The request is too large.");
  let value;
  try { value = await request.json(); } catch { throw new TypeError("Send a valid JSON request."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("The request body is invalid.");
  return value;
}
function dbRequired(env) {
  if (!env.DB) throw new Error("database_not_configured");
}
async function voterHash(request) {
  const key = request.headers.get("X-Voter-Key") || "";
  if (!/^[a-f0-9]{64}$/i.test(key)) return null;
  return sha256(key.toLowerCase());
}
async function loginLimitKey(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown-client";
  return hex(await hmac(env.SESSION_SECRET, "login-ip:" + ip));
}
async function recordLoginFailure(env, key, now) {
  const existing = await env.DB.prepare(
    "SELECT attempts, window_started_at, locked_until FROM auth_attempts WHERE key_hash = ?"
  ).bind(key).first();
  const windowValid = existing && now - Number(existing.window_started_at) < LOGIN_WINDOW_MS;
  const attempts = windowValid ? Number(existing.attempts) + 1 : 1;
  const windowStarted = windowValid ? Number(existing.window_started_at) : now;
  const lockedUntil = attempts >= LOGIN_MAX_ATTEMPTS ? now + LOGIN_LOCK_MS : 0;
  await env.DB.prepare(
    `INSERT INTO auth_attempts (key_hash, attempts, window_started_at, locked_until)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key_hash) DO UPDATE SET
       attempts = excluded.attempts,
       window_started_at = excluded.window_started_at,
       locked_until = excluded.locked_until`
  ).bind(key, attempts, windowStarted, lockedUntil).run();
  return { attempts, lockedUntil };
}
async function adminSession(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  const tokenHash = await sha256(token.toLowerCase());
  const now = Date.now();
  const row = await env.DB.prepare(
    "SELECT idle_expires_at, absolute_expires_at FROM admin_sessions WHERE session_hash = ?"
  ).bind(tokenHash).first();
  if (!row || Number(row.idle_expires_at) <= now || Number(row.absolute_expires_at) <= now) {
    await env.DB.prepare("DELETE FROM admin_sessions WHERE session_hash = ?").bind(tokenHash).run();
    return null;
  }
  const nextIdle = Math.min(Number(row.absolute_expires_at), now + IDLE_SESSION_MS);
  await env.DB.prepare("UPDATE admin_sessions SET idle_expires_at = ? WHERE session_hash = ?").bind(nextIdle, tokenHash).run();
  return { tokenHash, idleExpiresAt: nextIdle, absoluteExpiresAt: Number(row.absolute_expires_at) };
}
async function adminLogin(request, env) {
  if (!env.ADMIN_CODE || !env.SESSION_SECRET) {
    return response(request, env, { error: "Admin authentication is not configured." }, 503);
  }
  const key = await loginLimitKey(request, env);
  const now = Date.now();
  const existing = await env.DB.prepare(
    "SELECT attempts, window_started_at, locked_until FROM auth_attempts WHERE key_hash = ?"
  ).bind(key).first();
  if (existing && Number(existing.locked_until) > now) {
    return response(request, env, { error: "Too many attempts. Try again later." }, 429, {
      "Retry-After": String(Math.ceil((Number(existing.locked_until) - now) / 1000))
    });
  }
  const body = await readJson(request);
  const supplied = String(body.code || "");
  if (supplied.length < 1 || supplied.length > 128) {
    await recordLoginFailure(env, key, now);
    return response(request, env, { error: "The access code is not valid." }, 401);
  }
  const suppliedMac = await hmac(env.SESSION_SECRET, "admin-code:" + supplied);
  const expectedMac = await hmac(env.SESSION_SECRET, "admin-code:" + env.ADMIN_CODE);
  if (!constantTimeEqual(suppliedMac, expectedMac)) {
    const failed = await recordLoginFailure(env, key, now);
    if (failed.lockedUntil > now) return response(request, env, { error: "Too many attempts. Access is temporarily locked." }, 429);
    return response(request, env, { error: "The access code is not valid." }, 401);
  }
  await env.DB.prepare("DELETE FROM auth_attempts WHERE key_hash = ?").bind(key).run();
  const token = randomToken();
  const tokenHash = await sha256(token);
  const idleExpiry = now + IDLE_SESSION_MS;
  const absoluteExpiry = now + ABSOLUTE_SESSION_MS;
  await env.DB.prepare(
    "INSERT INTO admin_sessions (session_hash, created_at, idle_expires_at, absolute_expires_at) VALUES (?, ?, ?, ?)"
  ).bind(tokenHash, now, idleExpiry, absoluteExpiry).run();
  return response(request, env, { ok: true, token, idleExpiresAt: idleExpiry, absoluteExpiresAt: absoluteExpiry });
}
async function getPollRows(env, includePrivate) {
  const query = includePrivate
    ? "SELECT * FROM polls ORDER BY created_at DESC"
    : "SELECT * FROM polls WHERE status NOT IN ('draft','archived') ORDER BY created_at DESC";
  const [pollResult, optionResult] = await Promise.all([
    env.DB.prepare(query).all(),
    env.DB.prepare("SELECT * FROM poll_options ORDER BY position ASC").all()
  ]);
  return { polls: pollResult.results || [], options: optionResult.results || [] };
}
async function listPolls(request, env, includePrivate = false) {
  const voter = includePrivate ? null : await voterHash(request);
  const { polls, options } = await getPollRows(env, includePrivate);
  let ballotRows = [];
  if (voter) {
    const result = await env.DB.prepare(
      "SELECT poll_id, option_ids, submitted_at FROM ballots WHERE voter_hash = ? ORDER BY submitted_at DESC"
    ).bind(voter).all();
    ballotRows = result.results || [];
  }
  const ballotsByPoll = new Map(ballotRows.map((row) => [row.poll_id, row]));
  const optionsByPoll = new Map();
  for (const option of options) {
    if (!optionsByPoll.has(option.poll_id)) optionsByPoll.set(option.poll_id, []);
    optionsByPoll.get(option.poll_id).push(option);
  }
  const now = Date.now();
  const resultPolls = polls.map((row) => {
    const ballot = ballotsByPoll.get(row.id);
    const status = effectiveStatus(row, now);
    const visible = includePrivate || canRevealResults({ ...row, status }, Boolean(ballot), now);
    return {
      id: row.id, title: row.title, question: row.question, description: row.description,
      category: row.category, mode: row.mode, maxSelections: Number(row.max_selections),
      status: row.status, effectiveStatus: status, startsAt: row.starts_at, endsAt: row.ends_at,
      visibility: row.visibility, totalBallots: visible ? Number(row.total_ballots) : null,
      resultsVisible: visible,
      options: (optionsByPoll.get(row.id) || []).map((option) => ({
        id: option.id, label: option.label, color: option.color,
        votes: visible ? Number(option.votes) : null
      }))
    };
  });
  const ballots = ballotRows.map((row) => ({
    pollId: row.poll_id, optionIds: JSON.parse(row.option_ids), submittedAt: row.submitted_at
  }));
  return { polls: resultPolls, ballots };
}
async function createPoll(request, env) {
  const normalized = normalizePollInput(await readJson(request));
  const pollId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const statements = [
    env.DB.prepare(
      `INSERT INTO polls
       (id, title, question, description, category, mode, max_selections, status, starts_at, ends_at, visibility, total_ballots, created_at)
       VALUES (?, ?, ?, ?, 'COMMUNITY', ?, ?, ?, ?, ?, ?, 0, ?)`
    ).bind(
      pollId, normalized.title, normalized.question, normalized.description,
      normalized.mode, normalized.maxSelections, normalized.status,
      normalized.startsAt, normalized.endsAt, normalized.visibility, createdAt
    ),
    ...normalized.options.map((option, index) => env.DB.prepare(
      "INSERT INTO poll_options (id, poll_id, label, color, votes, position) VALUES (?, ?, ?, ?, 0, ?)"
    ).bind(crypto.randomUUID(), pollId, option.label, option.color, index))
  ];
  await env.DB.batch(statements);
  return response(request, env, { ok: true, pollId }, 201);
}
async function submitVote(request, env) {
  const voter = await voterHash(request);
  if (!voter) return response(request, env, { error: "A valid browser voting key is required." }, 400);
  const body = await readJson(request);
  const pollId = String(body.pollId || "");
  const selected = Array.isArray(body.optionIds) ? body.optionIds.map(String) : [];
  if (!pollId || selected.length < 1 || selected.length > 12 || new Set(selected).size !== selected.length) {
    return response(request, env, { error: "Choose valid answer options." }, 400);
  }
  const poll = await env.DB.prepare("SELECT * FROM polls WHERE id = ?").bind(pollId).first();
  if (!poll) return response(request, env, { error: "That poll no longer exists." }, 404);
  if (effectiveStatus(poll) !== "active") return response(request, env, { error: "Voting is not open for this poll." }, 409);
  const limit = poll.mode === "multiple" ? Number(poll.max_selections) : 1;
  if (selected.length > limit) return response(request, env, { error: "Choose no more than " + limit + " option(s)." }, 400);
  const placeholders = selected.map(() => "?").join(",");
  const valid = await env.DB.prepare(
    "SELECT id FROM poll_options WHERE poll_id = ? AND id IN (" + placeholders + ")"
  ).bind(pollId, ...selected).all();
  if ((valid.results || []).length !== selected.length) {
    return response(request, env, { error: "One of those options is no longer available." }, 409);
  }
  const ballotId = crypto.randomUUID();
  const submittedAt = new Date().toISOString();
  const statements = [
    env.DB.prepare(
      `INSERT OR IGNORE INTO ballots (id, poll_id, voter_hash, option_ids, submitted_at)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(ballotId, pollId, voter, JSON.stringify(selected), submittedAt),
    ...selected.map((optionId) => env.DB.prepare(
      `UPDATE poll_options SET votes = votes + 1
       WHERE id = ? AND poll_id = ?
       AND EXISTS (SELECT 1 FROM ballots WHERE id = ?)`
    ).bind(optionId, pollId, ballotId)),
    env.DB.prepare(
      `UPDATE polls SET total_ballots = total_ballots + 1
       WHERE id = ? AND EXISTS (SELECT 1 FROM ballots WHERE id = ?)`
    ).bind(pollId, ballotId)
  ];
  const results = await env.DB.batch(statements);
  if (!results[0]?.meta?.changes) {
    return response(request, env, { error: "A ballot has already been submitted for this poll from this browser." }, 409);
  }
  return response(request, env, { ok: true, submittedAt }, 201);
}
async function updatePollStatus(request, env, pollId) {
  const body = await readJson(request);
  const next = String(body.status || "");
  if (!["active", "paused", "closed", "archived"].includes(next)) {
    return response(request, env, { error: "That status is not supported." }, 400);
  }
  const poll = await env.DB.prepare("SELECT * FROM polls WHERE id = ?").bind(pollId).first();
  if (!poll) return response(request, env, { error: "Poll not found." }, 404);
  const current = effectiveStatus(poll);
  if (!validStatusTransition(current, next)) {
    return response(request, env, { error: "Cannot move a " + current + " poll to " + next + "." }, 409);
  }
  await env.DB.prepare("UPDATE polls SET status = ? WHERE id = ?").bind(next, pollId).run();
  return response(request, env, { ok: true, status: next });
}
async function dispatch(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === "OPTIONS") {
    const headers = corsHeaders(request, env);
    if (!headers) return response(request, env, { error: "Origin not allowed." }, 403);
    return new Response(null, { status: 204, headers });
  }
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigin(origin, env)) return response(request, env, { error: "Origin not allowed." }, 403);
  if (path === "/api/v1/health" && request.method === "GET") {
    return response(request, env, {
      ok: true, service: "VoidPhantoms Voting API",
      configured: Boolean(env.DB && env.ADMIN_CODE && env.SESSION_SECRET)
    });
  }
  dbRequired(env);
  if (path === "/api/v1/polls" && request.method === "GET") return response(request, env, await listPolls(request, env));
  if (path === "/api/v1/votes" && request.method === "POST") return submitVote(request, env);
  if (path === "/api/v1/admin/login" && request.method === "POST") return adminLogin(request, env);
  if (path === "/api/v1/admin/logout" && request.method === "POST") {
    const authorization = request.headers.get("Authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
    if (/^[a-f0-9]{64}$/i.test(token)) {
      await env.DB.prepare("DELETE FROM admin_sessions WHERE session_hash = ?").bind(await sha256(token.toLowerCase())).run();
    }
    return response(request, env, { ok: true });
  }
  if (path.startsWith("/api/v1/admin/")) {
    const session = await adminSession(request, env);
    if (!session) return response(request, env, { error: "Admin session expired. Enter the access code again." }, 401);
    if (path === "/api/v1/admin/polls" && request.method === "GET") return response(request, env, await listPolls(request, env, true));
    if (path === "/api/v1/admin/polls" && request.method === "POST") return createPoll(request, env);
    const statusMatch = path.match(/^\/api\/v1\/admin\/polls\/([a-f0-9-]+)\/status$/i);
    if (statusMatch && request.method === "PATCH") return updatePollStatus(request, env, statusMatch[1]);
  }
  return response(request, env, { error: "Not found." }, 404);
}
export default {
  async fetch(request, env) {
    try {
      return await dispatch(request, env);
    } catch (error) {
      if (error instanceof TypeError) return response(request, env, { error: error.message }, 400);
      if (String(error?.message || "").includes("database_not_configured")) {
        return response(request, env, { error: "Voting database is not configured." }, 503);
      }
      return response(request, env, { error: "The voting service could not complete that request." }, 500);
    }
  }
};
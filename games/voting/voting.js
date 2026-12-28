"use strict";

(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const root = $("#main");
  if (!root) return;

  const endpoint = normalizeEndpoint(root.dataset.apiEndpoint || "");
  const storageKey = "voidphantoms.voting.browser-key.v1";
  const state = { polls: [], ballots: [], adminPolls: [], selectedPollId: null };
  let adminToken = null;
  let toastTimer = 0;
  let busy = false;

  function normalizeEndpoint(value) {
    if (!value) return "";
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" && !(url.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(url.hostname))) return "";
      return url.href.replace(/\/+$/, "");
    } catch {
      return "";
    }
  }

  function makeBrowserKey() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  }

  function getVoterKey() {
    try {
      const stored = localStorage.getItem(storageKey) || "";
      if (/^[a-f0-9]{64}$/i.test(stored)) return stored.toLowerCase();
      const key = makeBrowserKey();
      localStorage.setItem(storageKey, key);
      return key;
    } catch {
      return makeBrowserKey();
    }
  }

  const voterKey = getVoterKey();

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function safeColor(value) {
    const color = String(value || "").trim().toUpperCase();
    return /^#[0-9A-F]{6}$/.test(color) ? color : "#B99AFF";
  }

  function showToast(message, kind = "info") {
    const toast = $("#toast");
    toast.textContent = message;
    toast.dataset.kind = kind;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3200);
  }

  function setServiceState(mode, title, description) {
    const notice = $("#service-notice");
    notice.dataset.state = mode;
    $("#service-title").textContent = title;
    $("#service-description").textContent = description;
    $("#service-state").textContent = mode === "online" ? "CONNECTED" : mode === "checking" ? "CONNECTING" : "UNAVAILABLE";
  }

  async function request(path, options = {}) {
    if (!endpoint) throw new Error("The voting backend has not been connected yet.");
    const headers = new Headers({ "Accept": "application/json" });
    if (options.body !== undefined) headers.set("Content-Type", "application/json");
    if (options.voter !== false) headers.set("X-Voter-Key", voterKey);
    if (options.admin && adminToken) headers.set("Authorization", "Bearer " + adminToken);

    let response;
    try {
      response = await fetch(endpoint + path, {
        method: options.method || "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        cache: "no-store",
        credentials: "omit",
        mode: "cors",
        redirect: "error"
      });
    } catch {
      throw new Error("The voting service could not be reached. Check the connection and try again.");
    }

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = typeof payload.error === "string" ? payload.error : "The request could not be completed.";
      if (response.status === 401 && options.admin) {
        adminToken = null;
        state.adminPolls = [];
        renderAdminLocked();
        setView("explore");
        openAdminDialog();
      }
      throw new Error(message);
    }
    return payload;
  }

  function statusOf(poll) {
    return poll.effectiveStatus || poll.status || "unknown";
  }

  function statusLabel(status) {
    return ({
      active: "Active",
      upcoming: "Upcoming",
      paused: "Paused",
      draft: "Draft",
      closed: "Closed",
      archived: "Archived"
    })[status] || "Unavailable";
  }

  function formatDate(value, includeTime = false) {
    if (!value) return "Not set";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Not set";
    return new Intl.DateTimeFormat(undefined, includeTime
      ? { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }
      : { day: "numeric", month: "short", year: "numeric" }).format(date);
  }

  function relativeClose(poll) {
    if (!poll.endsAt) return "No closing date";
    const end = new Date(poll.endsAt).getTime();
    if (!Number.isFinite(end)) return "Closing date unavailable";
    const days = Math.ceil((end - Date.now()) / 86400000);
    if (days < 0) return "Closed";
    if (days === 0) return "Closes today";
    return "Closes in " + days + " day" + (days === 1 ? "" : "s");
  }

  function getPoll(id) {
    return state.polls.find(poll => poll.id === id) || null;
  }

  function getBallot(pollId) {
    return state.ballots.find(ballot => ballot.pollId === pollId) || null;
  }

  function canSeeResults(poll) {
    return poll.resultsVisible === true;
  }

  async function loadPublic() {
    setServiceState("checking", "Connecting to the voting service", "Checking poll availability and loading the community board.");
    if (!endpoint) {
      setServiceState("offline", "Voting service is not connected yet", "The page is ready, but the server and database still need deployment.");
      renderAll();
      return;
    }
    try {
      const health = await request("/api/v1/health", { voter: false });
      if (!health.configured) {
        setServiceState("offline", "Voting service needs configuration", "The API is online, but its database or required secrets are not configured.");
        renderAll();
        return;
      }
      const payload = await request("/api/v1/polls");
      state.polls = Array.isArray(payload.polls) ? payload.polls : [];
      state.ballots = Array.isArray(payload.ballots) ? payload.ballots : [];
      if (!getPoll(state.selectedPollId)) {
        const first = state.polls.find(poll => statusOf(poll) === "active") || state.polls[0] || null;
        state.selectedPollId = first ? first.id : null;
      }
      setServiceState("online", "Voting service connected", "Polls and ballots are synced with the community voting service.");
      renderAll();
    } catch (error) {
      setServiceState("offline", "Voting service is unavailable", error.message);
      renderAll();
    }
  }

  function setView(view) {
    const valid = ["explore", "results", "activity", "admin"];
    if (!valid.includes(view)) return;
    if (view === "admin" && !adminToken) {
      openAdminDialog();
      return;
    }
    $$(".view-tab").forEach(tab => {
      const active = tab.dataset.view === view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    $$(".app-view").forEach(section => {
      const active = section.id === "view-" + view;
      section.classList.toggle("is-visible", active);
      section.hidden = !active;
    });
    if (view === "admin") renderAdmin();
    else renderAll();
  }

  function renderAll() {
    renderFeatured();
    renderPollList();
    renderResults();
    renderActivity();
    $("#active-count").textContent = state.polls.filter(poll => statusOf(poll) === "active").length + " active polls";
    renderAdminLocked();
  }

  const MR_VOID_VOTING_SVG = "<svg class=\"mascot-svg\" viewBox=\"0 0 180 180\" role=\"img\" aria-labelledby=\"mr-void-voting-title mr-void-voting-desc\" focusable=\"false\">\n              <title id=\"mr-void-voting-title\">Mr Void the number scout</title>\n              <desc id=\"mr-void-voting-desc\">Mr Void is a lavender space explorer who presents the community question.</desc>\n              <defs>\n                <linearGradient id=\"mr-void-voting-hood\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#cbb0ff\"/><stop offset=\".58\" stop-color=\"#8d68d1\"/><stop offset=\"1\" stop-color=\"#6846a7\"/></linearGradient>\n                <linearGradient id=\"mr-void-voting-suit\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#49345f\"/><stop offset=\"1\" stop-color=\"#21182f\"/></linearGradient>\n                <linearGradient id=\"mr-void-voting-scarf\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"0\"><stop offset=\"0\" stop-color=\"#ffe0a8\"/><stop offset=\"1\" stop-color=\"#f4a85f\"/></linearGradient>\n              </defs>\n              <circle class=\"mascot-orbit\" cx=\"90\" cy=\"88\" r=\"66\" fill=\"none\" stroke=\"#a98adf\" stroke-opacity=\".35\" stroke-width=\"1.5\" stroke-dasharray=\"3 7\"/>\n              <circle cx=\"29\" cy=\"70\" r=\"3\" fill=\"#ffc17e\"/>\n              <circle cx=\"149\" cy=\"52\" r=\"2.5\" fill=\"#c9afff\"/>\n              <path d=\"M145 112l3.5 7 7 3.5-7 3.5-3.5 7-3.5-7-7-3.5 7-3.5z\" fill=\"#ffc17e\" opacity=\".75\"/>\n              <ellipse cx=\"90\" cy=\"164\" rx=\"34\" ry=\"6\" fill=\"#07050f\" opacity=\".45\"/>\n              <g class=\"mascot-body\">\n                <path d=\"M73 139l-3 17q8 5 18 1l2-17zM96 140l2 17q9 4 17-1l-5-19z\" fill=\"#30213f\" stroke=\"#b59ae8\" stroke-width=\"2\" stroke-linejoin=\"round\"/>\n                <path d=\"M67 153q8 5 20 1l2 8q-11 5-25 0zM98 154q10 4 19-1l5 8q-10 7-23 1z\" fill=\"#171122\" stroke=\"#b59ae8\" stroke-width=\"1.5\"/>\n                <path d=\"M59 119q8-13 31-14 23 1 31 14l7 27q-37 15-76 0z\" fill=\"url(#mr-void-voting-suit)\" stroke=\"#9f81d5\" stroke-width=\"2\"/>\n                <path d=\"M70 111q20 13 40 0l-4 10q-16 12-32 0z\" fill=\"url(#mr-void-voting-scarf)\" stroke=\"#ffe5bd\" stroke-opacity=\".5\" stroke-width=\"1\"/>\n                <path d=\"M82 120l8 6 8-6-4 17h-8z\" fill=\"#ffc17e\" opacity=\".9\"/>\n                <g class=\"mascot-arm-left\">\n                  <path d=\"M63 119q-12 2-18 13l-7 8\" fill=\"none\" stroke=\"#9f81d5\" stroke-width=\"11\" stroke-linecap=\"round\"/>\n                  <path d=\"M63 119q-12 2-18 13l-7 8\" fill=\"none\" stroke=\"#47325e\" stroke-width=\"7\" stroke-linecap=\"round\"/>\n                  <circle cx=\"37\" cy=\"141\" r=\"7\" fill=\"#f1d7ca\" stroke=\"#9f81d5\" stroke-width=\"2\"/>\n                </g>\n                <g class=\"mascot-arm-right\">\n                  <path d=\"M118 119q12 2 18 13l7 8\" fill=\"none\" stroke=\"#9f81d5\" stroke-width=\"11\" stroke-linecap=\"round\"/>\n                  <path d=\"M118 119q12 2 18 13l7 8\" fill=\"none\" stroke=\"#47325e\" stroke-width=\"7\" stroke-linecap=\"round\"/>\n                  <circle cx=\"143\" cy=\"141\" r=\"7\" fill=\"#f1d7ca\" stroke=\"#9f81d5\" stroke-width=\"2\"/>\n                </g>\n                <circle cx=\"90\" cy=\"133\" r=\"10\" fill=\"#21172e\" stroke=\"#d2b7ff\" stroke-width=\"1.5\"/>\n                <path d=\"M90 125l2.4 5.2 5.6.6-4.1 3.7 1.1 5.4-5-2.7-5 2.7 1.1-5.4-4.1-3.7 5.6-.6z\" fill=\"#ffc17e\"/>\n                <g class=\"mascot-head\">\n                  <path d=\"M53 77q-5-48 37-53 40-1 40 52l-7 27q-11 19-34 19-22 0-34-19z\" fill=\"url(#mr-void-voting-hood)\" stroke=\"#d3bdff\" stroke-width=\"2\"/>\n                  <path d=\"M61 76q0-35 29-36 30 1 29 36-1 34-29 38-28-4-29-38z\" fill=\"#f3d9ce\" stroke=\"#ffe8dc\" stroke-width=\"1.5\"/>\n                  <path d=\"M58 70q2-33 30-39 21-3 34 14-13-4-21 0-8 3-13 12-8-4-14 1-7 5-16 12z\" fill=\"#7550ae\"/>\n                  <path d=\"M73 39q5-17 20-18 13 0 20 12-16-6-26 1-7 5-14 5z\" fill=\"#b99aff\"/>\n                  <path d=\"M54 76q-8 4-4 16 4 7 12 5M126 76q8 4 4 16-4 7-12 5\" fill=\"none\" stroke=\"#ad8be9\" stroke-width=\"5\" stroke-linecap=\"round\"/>\n                  <path class=\"mascot-brows\" d=\"M72 72q7-5 13 0M96 72q7-5 13 0\" fill=\"none\" stroke=\"#75506c\" stroke-width=\"2.7\" stroke-linecap=\"round\"/>\n                  <g class=\"mascot-eye-open\" fill=\"#3a2945\">\n                    <ellipse cx=\"79\" cy=\"81\" rx=\"3.1\" ry=\"4.1\"/><ellipse cx=\"101\" cy=\"81\" rx=\"3.1\" ry=\"4.1\"/>\n                    <circle cx=\"80\" cy=\"79.5\" r=\"1\" fill=\"#fff\"/><circle cx=\"102\" cy=\"79.5\" r=\"1\" fill=\"#fff\"/>\n                  </g>\n                  <g class=\"mascot-eye-happy\" fill=\"none\" stroke=\"#3a2945\" stroke-width=\"2.8\" stroke-linecap=\"round\">\n                    <path d=\"M73 82q6-8 12 0M95 82q6-8 12 0\"/>\n                  </g>\n                  <circle cx=\"68\" cy=\"90\" r=\"4\" fill=\"#e9979a\" opacity=\".38\"/>\n                  <circle cx=\"112\" cy=\"90\" r=\"4\" fill=\"#e9979a\" opacity=\".38\"/>\n                  <path class=\"mascot-mouth-smile\" d=\"M83 94q7 8 14 0\" fill=\"none\" stroke=\"#8b536b\" stroke-width=\"2.5\" stroke-linecap=\"round\"/>\n                  <ellipse class=\"mascot-mouth-surprise\" cx=\"90\" cy=\"95\" rx=\"4\" ry=\"5\" fill=\"#8b536b\"/>\n                  <path class=\"mascot-mouth-sad\" d=\"M83 98q7-8 14 0\" fill=\"none\" stroke=\"#8b536b\" stroke-width=\"2.5\" stroke-linecap=\"round\"/>\n                  <path class=\"mascot-mouth-flat\" d=\"M84 96h12\" fill=\"none\" stroke=\"#8b536b\" stroke-width=\"2.5\" stroke-linecap=\"round\"/>\n                  <path d=\"M82 106q8 4 16 0\" fill=\"none\" stroke=\"#fff0e7\" stroke-width=\"2\" stroke-linecap=\"round\" opacity=\".65\"/>\n                  <path d=\"M123 49l6-5 6 5-6 5z\" fill=\"#ffc17e\" stroke=\"#fff0d7\" stroke-width=\"1\"/>\n                </g>\n              </g>\n              <path class=\"mascot-twinkle\" d=\"M24 111l3-6 3 6 6 3-6 3-3 6-3-6-6-3z\" fill=\"#c9afff\"/>\n              <circle class=\"mascot-twinkle\" cx=\"151\" cy=\"88\" r=\"2.5\" fill=\"#ffc17e\"/>\n            </svg>";

  function questionGuide(question) {
    return '<div class="question-guide is-reacting" data-mood="hint">' +
      '<div class="question-mascot-art">' + MR_VOID_VOTING_SVG + '</div>' +
      '<div class="question-bubble"><span class="question-speaker">MR VOID ASKS</span>' +
      '<p>' + escapeHtml(question) + '</p></div></div>';
  }

  function renderFeatured() {
    const container = $("#featured-poll");
    const poll = getPoll(state.selectedPollId);
    if (!poll) {
      container.innerHTML = '<div class="empty-state featured-empty">' +
        questionGuide("No community question is open yet. Check back when the next poll is published.") +
        '<strong>No open poll right now.</strong><p>When an administrator publishes a question, it will appear here.</p></div>';
      return;
    }

    const status = statusOf(poll);
    const ballot = getBallot(poll.id);
    const options = Array.isArray(poll.options) ? poll.options : [];
    const modeLabel = poll.mode === "multiple"
      ? "Choose up to " + Number(poll.maxSelections || 1) + " options"
      : "Choose one option";
    let actionBlock = "";

    if (ballot) {
      actionBlock = '<div class="vote-success"><span class="success-icon" aria-hidden="true">✓</span>' +
        '<div><strong>Your vote has been recorded.</strong><p>You selected ' + ballot.optionIds.length +
        ' option' + (ballot.optionIds.length === 1 ? "" : "s") + '.</p>' +
        (canSeeResults(poll) ? '<button class="button button-quiet" type="button" data-action="go-results">View results</button>' :
          '<p class="vote-help">Results will appear when the poll settings allow them to be shared.</p>') +
        '</div></div>';
    } else if (status === "active") {
      const inputType = poll.mode === "multiple" ? "checkbox" : "radio";
      const rows = options.map((option, index) => {
        const color = safeColor(option.color);
        const letter = String.fromCharCode(65 + index);
        return '<label class="vote-option" style="--option-color:' + color + '">' +
          '<input type="' + inputType + '" name="vote-choice" value="' + escapeHtml(option.id) + '">' +
          '<span class="option-swatch" aria-hidden="true"></span>' +
          '<span class="option-copy"><strong>' + escapeHtml(option.label) + '</strong>' +
          '<small>Option ' + letter + '</small></span><span class="selection-mark" aria-hidden="true">✓</span></label>';
      }).join("");
      actionBlock = '<form class="vote-form" id="vote-form" data-poll-id="' + escapeHtml(poll.id) + '">' +
        '<fieldset class="vote-fieldset"><legend>' + escapeHtml(modeLabel) + '</legend>' +
        '<div class="vote-options">' + rows + '</div></fieldset>' +
        '<p class="vote-help">One ballot is accepted per browser profile for this poll.</p>' +
        '<div class="vote-actions"><button class="button button-primary" type="submit">Submit vote <span aria-hidden="true">↗</span></button>' +
        '<span class="vote-footnote">Your selection is sent securely to the voting service.</span></div></form>';
    } else {
      const descriptions = {
        upcoming: "Voting opens " + formatDate(poll.startsAt, true) + ".",
        paused: "This poll is temporarily paused by the administrator.",
        draft: "This poll has not been published.",
        closed: "This poll is closed and no longer accepts ballots.",
        archived: "This poll has been archived."
      };
      actionBlock = '<div class="vote-success"><span class="success-icon" aria-hidden="true">i</span><div>' +
        '<strong>' + escapeHtml(statusLabel(status)) + '</strong><p>' + escapeHtml(descriptions[status] || "Voting is not available.") + '</p>' +
        (canSeeResults(poll) ? '<button class="button button-quiet" type="button" data-action="go-results">View results</button>' : "") +
        '</div></div>';
    }

    const facts = '<div class="poll-facts"><span>◉ <b>' +
      (poll.totalBallots === null ? "Hidden" : Number(poll.totalBallots || 0)) +
      '</b> ballots</span><span>◷ <b>' + escapeHtml(relativeClose(poll)) +
      '</b></span><span>▤ <b>' + (poll.mode === "multiple" ? "Multiple choice" : "Single choice") + '</b></span></div>';

    container.innerHTML = '<div class="featured-content"><div class="poll-meta-line">' +
      '<span class="status-chip ' + escapeHtml(status) + '">' + escapeHtml(statusLabel(status)) + '</span>' +
      '<span class="category-chip">' + escapeHtml(poll.category || "COMMUNITY") + '</span></div>' +
      '<h2 class="featured-title">' + escapeHtml(poll.title) + '</h2>' +
      questionGuide(poll.question) +
      '<p class="featured-description">' + escapeHtml(poll.description || "Choose the option that best reflects your view.") + '</p>' +
      facts + actionBlock + '</div>';
  }

  function renderPollList() {
    const container = $("#poll-list");
    const filter = $("#poll-filter").value;
    const polls = state.polls.filter(poll => {
      const status = statusOf(poll);
      return filter === "all" || status === filter;
    }).filter(poll => poll.id !== state.selectedPollId);

    if (!polls.length) {
      container.innerHTML = '<div class="empty-state poll-empty"><strong>No other questions to show.</strong>' +
        '<p>New community polls will appear here when they are published.</p></div>';
      return;
    }
    container.innerHTML = polls.map(poll => {
      const status = statusOf(poll);
      const ballot = getBallot(poll.id);
      return '<article class="poll-card"><div class="poll-card-top">' +
        '<span class="status-chip ' + escapeHtml(status) + '">' + escapeHtml(statusLabel(status)) + '</span>' +
        '<span class="category-chip">' + escapeHtml(poll.category || "COMMUNITY") + '</span></div>' +
        '<h4>' + escapeHtml(poll.title) + '</h4><p>' + escapeHtml(poll.question) + '</p>' +
        '<div class="poll-card-bottom"><span>' +
        (poll.totalBallots === null ? "Results hidden" : Number(poll.totalBallots || 0) + " ballots") +
        (ballot ? " · Voted" : "") + '</span>' +
        '<button class="card-action" type="button" data-action="select-poll" data-poll-id="' +
        escapeHtml(poll.id) + '">Open poll ↗</button></div></article>';
    }).join("");
  }

  function renderResults() {
    const container = $("#results-list");
    const eligible = state.polls.filter(canSeeResults);
    $("#results-count").textContent = eligible.length + " poll" + (eligible.length === 1 ? "" : "s");
    if (!eligible.length) {
      container.innerHTML = '<div class="empty-state"><strong>Results are not public yet.</strong>' +
        '<p>Results will appear here when the poll settings allow them to be shared.</p></div>';
      return;
    }
    container.innerHTML = eligible.map(poll => {
      const total = Math.max(0, Number(poll.totalBallots) || 0);
      const options = (poll.options || []).map(option => {
        const votes = Math.max(0, Number(option.votes) || 0);
        const percent = total ? Math.round((votes / total) * 100) : 0;
        return { label: option.label, votes, percent, color: safeColor(option.color) };
      }).sort((a, b) => b.votes - a.votes);
      const rows = options.map((option, index) =>
        '<div class="result-bar-row"><div class="result-bar-meta"><span>' +
        escapeHtml(option.label) + (index === 0 && option.votes > 0 ? " · Leading" : "") +
        '</span><span>' + option.votes + ' <b>(' + option.percent + '%)</b></span></div>' +
        '<div class="bar-track" role="img" aria-label="' + escapeHtml(option.label) + ': ' +
        option.votes + ' votes, ' + option.percent + ' percent"><div class="bar-fill" style="--bar-width:' +
        Math.max(0, Math.min(100, option.percent)) + '%;--bar-color:' + option.color + '"></div></div></div>'
      ).join("");
      return '<article class="result-card"><div class="result-card-head"><h3>' +
        escapeHtml(poll.title) + '</h3><span class="status-chip ' + escapeHtml(statusOf(poll)) + '">' +
        escapeHtml(statusLabel(statusOf(poll))) + '</span></div><p>' + escapeHtml(poll.question) +
        '</p><div class="result-summary"><span><strong>' + total + '</strong> submitted ballots</span>' +
        '<span>' + (poll.mode === "multiple" ? "Multi-select" : "Single choice") +
        '</span></div><div class="result-bars">' + rows +
        '</div><div class="result-card-foot"><span>' +
        (poll.mode === "multiple" ? "Percentages use submitted ballots as the denominator; totals may exceed 100%." : "Share of submitted ballots") +
        '</span><strong>' + options.length + ' options</strong></div></article>';
    }).join("");
  }

  function renderActivity() {
    const container = $("#activity-list");
    const ballots = state.ballots.slice().sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
    $("#activity-count").textContent = ballots.length + " ballot" + (ballots.length === 1 ? "" : "s");
    if (!ballots.length) {
      container.innerHTML = '<div class="activity-empty"><span class="empty-symbol" aria-hidden="true">◷</span>' +
        '<h3>Your voting history starts here.</h3><p>When you submit a ballot, this page will show it on this browser.</p>' +
        '<button class="button button-primary" type="button" data-action="go-explore">Explore polls <span aria-hidden="true">↗</span></button></div>';
      return;
    }
    container.innerHTML = ballots.map(ballot => {
      const poll = getPoll(ballot.pollId);
      const labels = (ballot.optionIds || []).map(id => poll && poll.options
        ? poll.options.find(option => option.id === id)?.label : "").filter(Boolean);
      return '<article class="activity-item"><div><h3>' + escapeHtml(poll?.title || "Archived poll") +
        '</h3><p>' + escapeHtml(labels.join(" · ") || "Selection details unavailable") +
        '</p></div><time datetime="' + escapeHtml(ballot.submittedAt) + '">Submitted ' +
        escapeHtml(formatDate(ballot.submittedAt, true)) + '</time></article>';
    }).join("");
  }

  function setViewTabs(view) {
    $$(".view-tab").forEach(tab => {
      const active = tab.dataset.view === view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    $$(".app-view").forEach(section => {
      const active = section.id === "view-" + view;
      section.classList.toggle("is-visible", active);
      section.hidden = !active;
    });
  }

  function openAdminDialog() {
    const dialog = $("#admin-dialog");
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    window.setTimeout(() => $("#admin-code").focus(), 40);
  }

  function closeAdminDialog() {
    const dialog = $("#admin-dialog");
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
  }

  function renderAdminLocked() {
    if (!adminToken && $("#admin-workspace")) {
      $("#admin-workspace").innerHTML = "";
    }
  }

  function optionEditorRow(label = "", color = "#B99AFF", index = 0) {
    const letter = String.fromCharCode(65 + index);
    return '<div class="admin-option-row">' +
      '<span class="option-index">' + letter + '</span>' +
      '<label class="admin-option-label"><span class="sr-only">Option ' + letter + ' label</span>' +
      '<input class="admin-option-text" name="option-label" maxlength="90" placeholder="Option ' + letter + '" value="' +
      escapeHtml(label) + '" required></label>' +
      '<label class="admin-option-colour"><span class="sr-only">Option ' + letter + ' colour</span>' +
      '<input class="admin-option-color" name="option-color" type="color" value="' + safeColor(color) + '" aria-label="Colour for option ' + letter + '"></label>' +
      '<button type="button" class="remove-option" data-admin-action="remove-option" aria-label="Remove option ' + letter + '">×</button></div>';
  }

  function renderAdmin() {
    if (!adminToken) return renderAdminLocked();
    const workspace = $("#admin-workspace");
    const activeCount = state.adminPolls.filter(poll => statusOf(poll) === "active").length;
    workspace.innerHTML = '<div class="section-heading admin-section-heading"><div><p class="eyebrow">PRIVATE POLL WORKSPACE</p>' +
      '<h2>Shape the next question.</h2><p class="section-subtitle">Create a poll, tune every answer and manage what is open to the community.</p></div>' +
      '<div class="admin-session-actions"><span class="admin-preview-badge">AUTHENTICATED SESSION</span>' +
      '<button class="button button-quiet" type="button" data-admin-action="logout">End session</button></div></div>' +
      '<div class="admin-session-note"><span class="admin-live-dot" aria-hidden="true"></span><p><strong>Private session active.</strong> Access expires after inactivity or when you end this session. Reloading this page clears the session.</p></div>' +
      '<div class="admin-overview"><div><span>ALL POLLS</span><strong>' + state.adminPolls.length + '</strong></div>' +
      '<div><span>ACTIVE</span><strong>' + activeCount + '</strong></div>' +
      '<div><span>OPTION COLOURS</span><strong>Custom</strong></div></div>' +
      '<div class="admin-grid"><section class="panel admin-form-panel">' +
      '<div class="panel-heading"><div><p class="eyebrow">NEW POLL</p><h3>Create a question</h3></div><span class="step-chip">POLL BUILDER</span></div>' +
      '<form id="create-poll-form" novalidate>' +
      '<label class="field-label" for="admin-title">Poll title</label><input id="admin-title" maxlength="80" placeholder="e.g. The next community build" required>' +
      '<label class="field-label" for="admin-question">Question asked by Void AI</label><textarea id="admin-question" rows="3" maxlength="240" placeholder="Write the question your community will answer…" required></textarea>' +
      '<label class="field-label" for="admin-description">Description <span class="optional">Optional</span></label><textarea id="admin-description" rows="2" maxlength="400" placeholder="Add context for the choices."></textarea>' +
      '<div class="field-row"><div><label class="field-label" for="admin-mode">Voting type</label><select id="admin-mode"><option value="single">Single choice</option><option value="multiple">Multiple choice</option></select></div>' +
      '<div><label class="field-label" for="admin-limit">Selection limit</label><select id="admin-limit" disabled><option value="2">Up to 2</option></select></div></div>' +
      '<div class="options-field-head"><div><span class="field-label">Answer options</span><small class="option-range">Choose between 2 and 12 options.</small></div>' +
      '<button class="text-button" type="button" data-admin-action="add-option">+ Add option</button></div>' +
      '<div class="admin-options" id="admin-options">' + optionEditorRow("", "#B99AFF", 0) + optionEditorRow("", "#FFC17E", 1) + '</div>' +
      '<div class="field-row date-row"><div><label class="field-label" for="admin-start">Opens</label><input id="admin-start" type="datetime-local"></div>' +
      '<div><label class="field-label" for="admin-end">Closes</label><input id="admin-end" type="datetime-local"></div></div>' +
      '<div class="field-row"><div><label class="field-label" for="admin-publication">Publication</label><select id="admin-publication"><option value="active">Publish after creation</option><option value="draft">Save as draft</option></select></div>' +
      '<div><label class="field-label" for="admin-visibility">Results visibility</label><select id="admin-visibility"><option value="live">Live results</option><option value="after_vote">After a person votes</option><option value="after_close">After poll closes</option></select></div></div>' +
      '<div class="form-error" id="admin-error" role="alert" hidden></div>' +
      '<button class="button button-primary create-button" type="submit">Create poll <span aria-hidden="true">↗</span></button>' +
      '<p class="form-footnote">The server validates option counts, labels, colours and poll settings.</p></form></section>' +
      '<section class="panel manage-panel"><div class="panel-heading"><div><p class="eyebrow">YOUR POLLS</p><h3>Manage questions</h3></div>' +
      '<span class="manage-total">' + state.adminPolls.length + '</span></div><div class="manage-list" id="manage-list"></div></section></div>';
    updateOptionRows();
    renderManageList();
  }

  function renderManageList() {
    const container = $("#manage-list");
    if (!container) return;
    if (!state.adminPolls.length) {
      container.innerHTML = '<div class="manage-empty">No polls yet. Create the first community question.</div>';
      return;
    }
    container.innerHTML = state.adminPolls.map(poll => {
      const status = statusOf(poll);
      let controls = "";
      if (status === "active") controls = '<button class="mini-action" data-admin-action="pause-poll" data-poll-id="' + escapeHtml(poll.id) + '">Pause</button><button class="mini-action" data-admin-action="close-poll" data-poll-id="' + escapeHtml(poll.id) + '">Close</button>';
      else if (status === "paused") controls = '<button class="mini-action" data-admin-action="resume-poll" data-poll-id="' + escapeHtml(poll.id) + '">Resume</button><button class="mini-action" data-admin-action="close-poll" data-poll-id="' + escapeHtml(poll.id) + '">Close</button>';
      else if (status === "upcoming") controls = '<button class="mini-action" data-admin-action="pause-poll" data-poll-id="' + escapeHtml(poll.id) + '">Pause</button><button class="mini-action" data-admin-action="close-poll" data-poll-id="' + escapeHtml(poll.id) + '">Close</button>';
      else if (status === "draft") controls = '<button class="mini-action" data-admin-action="publish-poll" data-poll-id="' + escapeHtml(poll.id) + '">Publish</button>';
      else if (status === "closed") controls = '<button class="mini-action" data-admin-action="archive-poll" data-poll-id="' + escapeHtml(poll.id) + '">Archive</button>';
      else controls = '<span class="optional">Archived</span>';
      const colorDots = (poll.options || []).map(option => '<i class="manage-colour-dot" style="--option-color:' + safeColor(option.color) + '" aria-hidden="true"></i>').join("");
      return '<article class="manage-item"><div class="manage-item-head"><h4>' + escapeHtml(poll.title) +
        '</h4><span class="status-chip ' + escapeHtml(status) + '">' + escapeHtml(statusLabel(status)) + '</span></div>' +
        '<p>' + Number(poll.totalBallots || 0) + ' ballots · ' + (poll.options || []).length + ' options</p>' +
        '<div class="manage-colours">' + colorDots + '</div><div class="manage-actions">' + controls + '</div></article>';
    }).join("");
  }

  function selectPoll(id) {
    if (!getPoll(id)) return;
    state.selectedPollId = id;
    $("#poll-filter").value = "all";
    setView("explore");
    $("#featured-poll").scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "center"
    });
  }

  async function submitVote(form) {
    const pollId = form.dataset.pollId;
    const poll = getPoll(pollId);
    if (!poll) return showToast("That poll could not be found.", "error");
    if (getBallot(pollId)) return showToast("A ballot has already been submitted for this poll.", "warning");
    const selected = $$('input[name="vote-choice"]:checked', form).map(input => input.value);
    const max = poll.mode === "multiple" ? Number(poll.maxSelections || 1) : 1;
    if (!selected.length) return showToast("Choose at least one option before submitting.", "warning");
    if (selected.length > max) return showToast("Choose no more than " + max + " options.", "warning");
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    button.textContent = "Submitting…";
    try {
      await request("/api/v1/votes", { method: "POST", body: { pollId, optionIds: selected } });
      await loadPublic();
      showToast("Your vote has been recorded.", "success");
    } catch (error) {
      button.disabled = false;
      button.textContent = "Submit vote";
      showToast(error.message, "error");
      await loadPublic();
    }
  }

  function openAdminDialog() {
    const dialog = $("#admin-dialog");
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    window.setTimeout(() => $("#admin-code").focus(), 50);
  }

  function closeAdminDialog() {
    const dialog = $("#admin-dialog");
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
  }

  async function loginAdmin(event) {
    event.preventDefault();
    const input = $("#admin-code");
    const error = $("#admin-login-error");
    const button = $("#admin-login-submit");
    const code = input.value;
    error.hidden = true;
    error.textContent = "";
    if (!code) {
      error.textContent = "Enter the access code.";
      error.hidden = false;
      input.focus();
      return;
    }
    button.disabled = true;
    button.textContent = "Verifying…";
    try {
      const result = await request("/api/v1/admin/login", { method: "POST", body: { code }, voter: false });
      if (!result.token) throw new Error("The server did not return a valid admin session.");
      adminToken = result.token;
      input.value = "";
      closeAdminDialog();
      await loadAdminPolls();
      setViewTabs("admin");
      renderAdmin();
      showToast("Admin workspace unlocked.", "success");
    } catch (failure) {
      input.value = "";
      error.textContent = failure.message;
      error.hidden = false;
      input.focus();
    } finally {
      button.disabled = false;
      button.textContent = "Unlock workspace";
    }
  }

  async function loadAdminPolls() {
    if (!adminToken) return;
    const result = await request("/api/v1/admin/polls", { admin: true });
    state.adminPolls = Array.isArray(result.polls) ? result.polls : [];
  }

  async function logoutAdmin() {
    const token = adminToken;
    try {
      if (token && endpoint) {
        await fetch(endpoint + "/api/v1/admin/logout", {
          method: "POST",
          headers: { Authorization: "Bearer " + token, Accept: "application/json" },
          cache: "no-store",
          credentials: "omit",
          mode: "cors"
        });
      }
    } catch {
      // The client session is still discarded locally if the network is unavailable.
    }
    adminToken = null;
    state.adminPolls = [];
    $("#admin-workspace").innerHTML = "";
    setViewTabs("explore");
    showToast("Admin session ended. Enter the code again for the next session.", "success");
  }

  function updateOptionRows() {
    const container = $("#admin-options");
    if (!container) return;
    const rows = $$(".admin-option-row", container);
    rows.forEach((row, index) => {
      const letter = String.fromCharCode(65 + index);
      $(".option-index", row).textContent = letter;
      $(".admin-option-text", row).setAttribute("aria-label", "Option " + letter + " label");
      $(".admin-option-color", row).setAttribute("aria-label", "Colour for option " + letter);
      const remove = $('[data-admin-action="remove-option"]', row);
      remove.disabled = rows.length <= 2;
      remove.setAttribute("aria-label", "Remove option " + letter);
    });
    const addButton = $('[data-admin-action="add-option"]');
    if (addButton) addButton.disabled = rows.length >= 12;
    updateSelectionLimit();
  }

  function updateSelectionLimit() {
    const mode = $("#admin-mode");
    const limit = $("#admin-limit");
    const container = $("#admin-options");
    if (!mode || !limit || !container) return;
    const count = $$(".admin-option-row", container).length;
    const previous = Number(limit.value || 2);
    limit.innerHTML = "";
    for (let index = 1; index <= count; index += 1) {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = "Up to " + index;
      limit.append(option);
    }
    limit.value = String(Math.max(1, Math.min(count, previous)));
    limit.disabled = mode.value !== "multiple";
    if (mode.value === "single") limit.value = "1";
    else if (Number(limit.value) < 2 && count >= 2) limit.value = "2";
  }

  function addOptionRow() {
    const container = $("#admin-options");
    const rows = $$(".admin-option-row", container);
    if (!container || rows.length >= 12) return;
    const row = document.createElement("div");
    row.className = "admin-option-row";
    row.innerHTML = optionEditorRow("", rows.length % 3 === 0 ? "#B99AFF" : rows.length % 3 === 1 ? "#FFC17E" : "#91DFC2", rows.length);
    container.append(row.firstElementChild);
    updateOptionRows();
    $(".admin-option-text", container.lastElementChild).focus();
  }

  async function createPoll(event) {
    event.preventDefault();
    if (!adminToken || busy) return;
    const title = $("#admin-title").value.trim();
    const question = $("#admin-question").value.trim();
    const description = $("#admin-description").value.trim();
    const mode = $("#admin-mode").value;
    const maxSelections = mode === "multiple" ? Number($("#admin-limit").value) : 1;
    const options = $$(".admin-option-row", $("#admin-options")).map(row => ({
      label: $(".admin-option-text", row).value.trim(),
      color: safeColor($(".admin-option-color", row).value)
    }));
    const startRaw = $("#admin-start").value;
    const endRaw = $("#admin-end").value;
    const startDate = startRaw ? new Date(startRaw) : new Date();
    const endDate = endRaw ? new Date(endRaw) : null;
    let message = "";
    if (title.length < 3) message = "Add a title with at least 3 characters.";
    else if (question.length < 8) message = "Write a question with at least 8 characters.";
    else if (description.length > 400) message = "The description is too long.";
    else if (options.length < 2 || options.length > 12) message = "Choose between 2 and 12 options.";
    else if (options.some(option => !option.label)) message = "Every option needs a label.";
    else if (new Set(options.map(option => option.label.toLocaleLowerCase())).size !== options.length) message = "Option labels must be unique.";
    else if (Number.isNaN(startDate.getTime())) message = "Choose a valid opening date.";
    else if (endDate && Number.isNaN(endDate.getTime())) message = "Choose a valid closing date.";
    else if (endDate && endDate <= startDate) message = "The closing time must be after the opening time.";
    else if (mode === "multiple" && (maxSelections < 1 || maxSelections > options.length)) message = "The selection limit must fit the available options.";

    const errorBox = $("#admin-error");
    errorBox.textContent = message;
    errorBox.hidden = !message;
    if (message) return;

    const submit = $('button[type="submit"]', $("#create-poll-form"));
    busy = true;
    submit.disabled = true;
    submit.textContent = "Creating poll…";
    try {
      await request("/api/v1/admin/polls", {
        method: "POST",
        admin: true,
        body: {
          title,
          question,
          description,
          mode,
          maxSelections,
          options,
          startsAt: startDate.toISOString(),
          endsAt: endDate ? endDate.toISOString() : null,
          publication: $("#admin-publication").value,
          visibility: $("#admin-visibility").value
        }
      });
      await Promise.all([loadAdminPolls(), loadPublic()]);
      renderAdmin();
      showToast("Poll created and saved.", "success");
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally {
      busy = false;
      if ($("#create-poll-form")) {
        const currentSubmit = $('button[type="submit"]', $("#create-poll-form"));
        currentSubmit.disabled = false;
        currentSubmit.innerHTML = 'Create poll <span aria-hidden="true">↗</span>';
      }
    }
  }

  async function managePoll(action, pollId) {
    if (!adminToken) return openAdminDialog();
    const nextStatus = {
      "pause-poll": "paused",
      "resume-poll": "active",
      "close-poll": "closed",
      "archive-poll": "archived",
      "publish-poll": "active"
    }[action];
    if (!nextStatus) return;
    try {
      await request("/api/v1/admin/polls/" + encodeURIComponent(pollId) + "/status", {
        method: "PATCH",
        admin: true,
        body: { status: nextStatus }
      });
      await Promise.all([loadAdminPolls(), loadPublic()]);
      renderAdmin();
      showToast("Poll " + statusLabel(nextStatus).toLowerCase() + ".", "success");
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  function handleClick(event) {
    const viewButton = event.target.closest("[data-view]");
    if (viewButton) {
      const view = viewButton.dataset.view;
      if (view === "admin") {
        if (adminToken) {
          loadAdminPolls().then(() => { setViewTabs("admin"); renderAdmin(); }).catch(error => showToast(error.message, "error"));
        } else openAdminDialog();
      } else setView(view);
      return;
    }

    const actionButton = event.target.closest("[data-action]");
    if (actionButton) {
      const action = actionButton.dataset.action;
      const pollId = actionButton.dataset.pollId;
      if (action === "select-poll") selectPoll(pollId);
      else if (action === "go-results") setView("results");
      else if (action === "go-explore") setView("explore");
      return;
    }

    const adminButton = event.target.closest("[data-admin-action]");
    if (adminButton) {
      const action = adminButton.dataset.adminAction;
      const pollId = adminButton.dataset.pollId;
      if (action === "add-option") addOptionRow();
      else if (action === "remove-option") {
        const row = adminButton.closest(".admin-option-row");
        if (row && !adminButton.disabled) { row.remove(); updateOptionRows(); }
      } else if (action === "logout") logoutAdmin();
      else managePoll(action, pollId);
      return;
    }
  }

  function handleChange(event) {
    if (event.target.id === "poll-filter") renderPollList();
    if (event.target.id === "admin-mode") updateSelectionLimit();
  }

  function handleSubmit(event) {
    if (event.target.id === "vote-form") { event.preventDefault(); submitVote(event.target); }
    else if (event.target.id === "admin-login-form") loginAdmin(event);
    else if (event.target.id === "create-poll-form") createPoll(event);
  }

  function handleKeyboard(event) {
    const tab = event.target.closest(".view-tab");
    if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const tabs = $$(".view-tab");
    const index = tabs.indexOf(tab);
    let next = index;
    if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;
    event.preventDefault();
    tabs[next].focus();
    if (tabs[next].dataset.view !== "admin") setView(tabs[next].dataset.view);
    else if (adminToken) setView("admin");
    else openAdminDialog();
  }

  document.addEventListener("click", handleClick);
  document.addEventListener("change", handleChange);
  document.addEventListener("submit", handleSubmit);
  document.addEventListener("keydown", handleKeyboard);
  $("#admin-login-cancel").addEventListener("click", closeAdminDialog);
  $("#admin-dialog").addEventListener("close", () => {
    if (!adminToken && $("#tab-admin").classList.contains("is-active")) setViewTabs("explore");
  });
  $("#poll-filter").addEventListener("change", renderPollList);

  loadPublic();
})();
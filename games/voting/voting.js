"use strict";

(() => {
  const STORAGE_KEY = "voidphantoms.voting.preview.v1";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const now = () => new Date();
  const isoFromLocal = (value) => value ? new Date(value).toISOString() : null;
  const safeText = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const uid = () => `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const seed = {
    polls: [
      {
        id: "vp-next-build", title: "The next build", question: "What should VoidPhantoms build next?",
        description: "Help set the direction for the next community-facing project. Choose the idea you'd most like to see brought to life.",
        category: "PROJECT DIRECTION", mode: "single", maxSelections: 1, status: "active",
        startsAt: "2026-12-20T09:00:00.000Z", endsAt: "2027-01-12T18:30:00.000Z", visibility: "live",
        totalBallots: 128, options: [
          {id:"next-mobile",label:"A VoidPhantoms companion app",votes:48},
          {id:"next-3d",label:"A deeper interactive 3D experience",votes:36},
          {id:"next-games",label:"More original browser games",votes:27},
          {id:"next-open",label:"An open-source starter toolkit",votes:17}
        ], createdBy: "VoidPhantoms"
      },
      {
        id: "vp-design-language", title: "Visual language", question: "Which visual direction should guide our next release?",
        description: "Select up to two directions. This is a multi-select example, so option percentages are measured against submitted ballots and may total more than 100%.",
        category: "DESIGN", mode: "multiple", maxSelections: 2, status: "active",
        startsAt: "2026-12-22T09:00:00.000Z", endsAt: "2027-01-18T18:30:00.000Z", visibility: "live",
        totalBallots: 75, options: [
          {id:"design-eclipse",label:"Eclipse — lavender and warm gold",votes:44},
          {id:"design-cosmic",label:"Cosmic — deep blue and cool cyan",votes:31},
          {id:"design-minimal",label:"Minimal — quiet contrast and space",votes:28},
          {id:"design-vivid",label:"Vivid — expressive colour and motion",votes:19}
        ], createdBy: "VoidPhantoms"
      },
      {
        id: "vp-arcade", title: "Arcade favourites", question: "Which kind of browser game should join the arcade?",
        description: "A closed example poll to demonstrate the results experience after voting ends.",
        category: "ARCADE", mode: "single", maxSelections: 1, status: "closed",
        startsAt: "2026-12-01T09:00:00.000Z", endsAt: "2026-12-20T18:30:00.000Z", visibility: "after_close",
        totalBallots: 94, options: [
          {id:"arcade-puzzle",label:"A strategy and puzzle game",votes:41},
          {id:"arcade-racing",label:"A fast arcade racer",votes:29},
          {id:"arcade-rhythm",label:"A rhythm and timing game",votes:24}
        ], createdBy: "VoidPhantoms"
      }
    ],
    ballots: []
  };

  let state = loadState();
  let selectedPollId = state.polls.find(poll => poll.status === "active")?.id || state.polls[0]?.id || null;
  let toastTimer = 0;

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || !Array.isArray(saved.polls) || !Array.isArray(saved.ballots)) return clone(seed);
      const validPolls = saved.polls.filter(poll => poll && typeof poll.id === "string" && Array.isArray(poll.options));
      return {polls: validPolls.length ? validPolls : clone(seed.polls), ballots: saved.ballots.filter(ballot => ballot && typeof ballot.pollId === "string" && Array.isArray(ballot.optionIds))};
    } catch { return clone(seed); }
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
    catch { showToast("Browser storage is unavailable. This change may not persist after refresh."); return false; }
  }
  function getPoll(id) { return state.polls.find(poll => poll.id === id) || null; }
  function getBallot(pollId) { return state.ballots.find(ballot => ballot.pollId === pollId) || null; }
  function effectiveStatus(poll) {
    const current = now().getTime();
    const starts = poll.startsAt ? new Date(poll.startsAt).getTime() : 0;
    const ends = poll.endsAt ? new Date(poll.endsAt).getTime() : Infinity;
    if (["draft","paused","closed","archived"].includes(poll.status)) return poll.status;
    if (Number.isFinite(starts) && current < starts) return "upcoming";
    if (Number.isFinite(ends) && current >= ends) return "closed";
    return "active";
  }
  function statusLabel(status) { return ({active:"Active",upcoming:"Upcoming",closed:"Closed",paused:"Paused",archived:"Archived",draft:"Draft"})[status] || "Unknown"; }
  function dateLabel(value, includeTime = false) {
    if (!value) return "Not set";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Not set";
    return new Intl.DateTimeFormat(undefined, includeTime ? {day:"numeric",month:"short",hour:"numeric",minute:"2-digit"} : {day:"numeric",month:"short",year:"numeric"}).format(date);
  }
  function relativeClose(poll) {
    if (!poll.endsAt) return "No closing date";
    const end = new Date(poll.endsAt).getTime();
    if (!Number.isFinite(end)) return "Closing date unavailable";
    const days = Math.ceil((end - now().getTime()) / 86400000);
    if (days < 0) return "Closed";
    if (days === 0) return "Closes today";
    return `Closes in ${days} day${days === 1 ? "" : "s"}`;
  }
  function totalSelections(poll) { return poll.options.reduce((sum, option) => sum + Math.max(0, Number(option.votes) || 0), 0); }
  function canSeeResults(poll) {
    const status = effectiveStatus(poll);
    if (poll.visibility === "live") return true;
    if (poll.visibility === "after_vote") return Boolean(getBallot(poll.id)) || ["closed","archived"].includes(status);
    return ["closed","archived"].includes(status);
  }
  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2800);
  }
  function setView(view) {
    const validViews = ["explore","results","activity","admin"];
    if (!validViews.includes(view)) return;
    $$(".view-tab").forEach(tab => {
      const active = tab.dataset.view === view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    $$(".app-view").forEach(section => {
      const active = section.id === `view-${view}`;
      section.classList.toggle("is-visible", active);
      section.hidden = !active;
    });
    renderAll();
  }
  function renderAll() {
    renderFeatured(); renderPollList(); renderResults(); renderActivity(); renderAdmin();
    $("#active-count").textContent = `${state.polls.filter(poll => effectiveStatus(poll) === "active").length} active polls`;
  }
  function renderFeatured() {
    const container = $("#featured-poll");
    const poll = getPoll(selectedPollId);
    if (!poll) {
      container.innerHTML = '<div class="empty-state"><strong>No poll selected.</strong><p>Choose a question from the community board.</p></div>';
      return;
    }
    const status = effectiveStatus(poll);
    const ballot = getBallot(poll.id);
    const resultVisible = canSeeResults(poll);
    const modeLabel = poll.mode === "multiple" ? `Choose up to ${poll.maxSelections} options` : "Choose one option";
    let actionBlock = "";
    if (ballot) {
      actionBlock = `<div class="vote-success"><span class="success-icon" aria-hidden="true">✓</span><div><strong>Your demo ballot is recorded.</strong><p>You selected ${ballot.optionIds.length} option${ballot.optionIds.length === 1 ? "" : "s"}. This confirmation is stored only in this browser.</p>${resultVisible ? `<button class="button button-quiet" type="button" data-action="go-results" data-poll-id="${safeText(poll.id)}">View results</button>` : `<p class="vote-help">Results will appear after the poll closes or becomes available.</p>`}</div></div>`;
    } else if (status === "active") {
      const inputType = poll.mode === "multiple" ? "checkbox" : "radio";
      const options = poll.options.map((option,index) => `<label class="vote-option"><input type="${inputType}" name="vote-choice" value="${safeText(option.id)}"><span class="option-copy"><strong>${safeText(option.label)}</strong><small>Option ${String.fromCharCode(65 + index)}</small></span><span class="selection-mark" aria-hidden="true">✓</span></label>`).join("");
      actionBlock = `<form class="vote-form" id="vote-form" data-poll-id="${safeText(poll.id)}"><fieldset style="border:0;padding:0;margin:0;min-width:0"><legend>${safeText(modeLabel)}</legend><div class="vote-options">${options}</div></fieldset><p class="vote-help">You can submit one demo ballot for this poll in this browser.</p><div class="vote-actions"><button class="button button-primary" type="submit">Submit demo vote <span aria-hidden="true">↗</span></button><span class="vote-footnote">No network request is made.</span></div></form>`;
    } else {
      const message = status === "upcoming" ? "This poll hasn't opened yet." : status === "paused" ? "Voting is temporarily paused." : status === "draft" ? "This poll is still a draft." : "This poll is closed.";
      const explanation = status === "upcoming" ? `Opens ${safeText(dateLabel(poll.startsAt,true))}.` : status === "paused" ? "Check back when the poll resumes." : status === "draft" ? "Publish this poll in Admin preview before accepting demo votes." : "New ballots are no longer accepted.";
      actionBlock = `<div class="vote-success"><span class="success-icon" aria-hidden="true">${status === "closed" ? "✓" : "i"}</span><div><strong>${safeText(message)}</strong><p>${explanation}</p>${resultVisible ? `<button class="button button-quiet" type="button" data-action="go-results" data-poll-id="${safeText(poll.id)}">View results</button>` : ""}</div></div>`;
    }
    container.innerHTML = `<div class="featured-content"><div class="poll-meta-line"><span class="status-chip ${safeText(status)}">${safeText(statusLabel(status))}</span><span class="category-chip">${safeText(poll.category || "COMMUNITY")}</span></div><h2 class="featured-title">${safeText(poll.question || poll.title)}</h2><p class="featured-description">${safeText(poll.description || "Cast your vote and help shape the conversation.")}</p><div class="poll-facts"><span>◉ <b>${Number(poll.totalBallots) || 0}</b> ballots</span><span>◷ <b>${safeText(relativeClose(poll))}</b></span><span>▤ <b>${poll.mode === "multiple" ? "Multiple choice" : "Single choice"}</b></span></div>${actionBlock}</div>`;
  }
  function renderPollList() {
    const container = $("#poll-list");
    const filter = $("#poll-filter").value;
    const polls = state.polls.filter(poll => {
      const status = effectiveStatus(poll);
      return filter === "all" || status === filter;
    }).filter(poll => poll.id !== selectedPollId);
    if (!polls.length) {
      container.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><strong>No polls in this view.</strong><p>Try another filter or create a demo poll in Admin preview.</p></div>';
      return;
    }
    container.innerHTML = polls.map(poll => {
      const status = effectiveStatus(poll);
      const voted = Boolean(getBallot(poll.id));
      return `<article class="poll-card"><div class="poll-card-top"><span class="status-chip ${safeText(status)}">${safeText(statusLabel(status))}</span><span class="category-chip">${safeText(poll.category || "COMMUNITY")}</span></div><h4>${safeText(poll.title)}</h4><p>${safeText(poll.description || poll.question)}</p><div class="poll-card-bottom"><span>${Number(poll.totalBallots)||0} ballots${voted ? " · Voted" : ""}</span><button class="card-action" type="button" data-action="select-poll" data-poll-id="${safeText(poll.id)}">Open poll ↗</button></div></article>`;
    }).join("");
  }
  function renderResults() {
    const container = $("#results-list");
    const eligible = state.polls.filter(canSeeResults);
    $("#results-count").textContent = `${eligible.length} poll${eligible.length === 1 ? "" : "s"}`;
    if (!eligible.length) {
      container.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><strong>Results are waiting.</strong><p>Results will appear here when the poll settings allow them to be shared.</p></div>';
      return;
    }
    container.innerHTML = eligible.map(poll => {
      const total = Math.max(0, Number(poll.totalBallots) || 0);
      const options = poll.options.map(option => {
        const votes = Math.max(0, Number(option.votes) || 0);
        const percent = total ? Math.round((votes / total) * 100) : 0;
        return {label:option.label,votes,percent};
      }).sort((a,b) => b.votes-a.votes);
      const rows = options.map((option,index) => `<div class="result-bar-row"><div class="result-bar-meta"><span>${safeText(option.label)}${index===0 && option.votes>0 ? " · Leading" : ""}</span><span>${option.votes} <b>(${option.percent}%)</b></span></div><div class="bar-track" role="img" aria-label="${safeText(option.label)}: ${option.votes} votes, ${option.percent} percent"><div class="bar-fill" style="--bar-width:${Math.max(0,Math.min(100,option.percent))}%"></div></div></div>`).join("");
      return `<article class="result-card"><div class="result-card-head"><h3>${safeText(poll.title)}</h3><span class="status-chip ${safeText(effectiveStatus(poll))}">${safeText(statusLabel(effectiveStatus(poll)))}</span></div><p>${safeText(poll.question)}</p><div class="result-summary"><span><strong>${total}</strong> submitted ballots</span><span>${poll.mode === "multiple" ? "Multi-select" : "Single choice"}</span></div><div class="result-bars">${rows || '<p class="vote-help">No options available.</p>'}</div><div class="result-card-foot"><span>${poll.mode === "multiple" ? "Percentages use ballots as the denominator; totals may exceed 100%." : "Share of submitted ballots"}</span><strong>${poll.options.length} options</strong></div></article>`;
    }).join("");
  }
  function renderActivity() {
    const container = $("#activity-list");
    const ballots = [...state.ballots].sort((a,b) => new Date(b.submittedAt)-new Date(a.submittedAt));
    $("#activity-count").textContent = `${ballots.length} ballot${ballots.length === 1 ? "" : "s"}`;
    if (!ballots.length) {
      container.innerHTML = '<div class="activity-empty"><span class="empty-symbol" aria-hidden="true">◷</span><h3>Your voting history starts here.</h3><p>When you submit a demo ballot, this page will keep a record on this browser.</p><button class="button button-primary" type="button" data-action="go-explore">Explore polls <span aria-hidden="true">↗</span></button></div>';
      return;
    }
    container.innerHTML = ballots.map(ballot => {
      const poll = getPoll(ballot.pollId);
      const labels = ballot.optionIds.map(id => poll?.options.find(option => option.id === id)?.label).filter(Boolean);
      return `<article class="activity-item"><div><h3>${safeText(poll?.title || "Archived demo poll")}</h3><p>${safeText(labels.join(" · ") || "Selection details unavailable")}</p></div><time datetime="${safeText(ballot.submittedAt)}">Submitted ${safeText(dateLabel(ballot.submittedAt,true))}</time></article>`;
    }).join("");
  }
  function renderAdmin() {
    const container = $("#manage-list");
    $("#manage-count").textContent = String(state.polls.length);
    if (!state.polls.length) { container.innerHTML = '<div class="manage-empty">No demo polls yet. Create your first question.</div>'; return; }
    container.innerHTML = state.polls.map(poll => {
      const status = effectiveStatus(poll);
      const controls = status === "active" ? `<button class="mini-action" data-action="pause-poll" data-poll-id="${safeText(poll.id)}">Pause</button><button class="mini-action" data-action="close-poll" data-poll-id="${safeText(poll.id)}">Close</button>` : status === "paused" ? `<button class="mini-action" data-action="resume-poll" data-poll-id="${safeText(poll.id)}">Resume</button><button class="mini-action" data-action="close-poll" data-poll-id="${safeText(poll.id)}">Close</button>` : status === "closed" ? `<button class="mini-action" data-action="archive-poll" data-poll-id="${safeText(poll.id)}">Archive</button>` : status === "archived" ? `<span class="optional">Archived</span>` : status === "draft" ? `<button class="mini-action" data-action="publish-poll" data-poll-id="${safeText(poll.id)}">Publish</button>` : `<button class="mini-action" data-action="close-poll" data-poll-id="${safeText(poll.id)}">Close</button>`;
      return `<article class="manage-item"><div class="manage-item-head"><h4>${safeText(poll.title)}</h4><span class="status-chip ${safeText(status)}">${safeText(statusLabel(status))}</span></div><p>${Number(poll.totalBallots)||0} ballots · ${poll.options.length} options</p><div class="manage-actions">${controls}</div></article>`;
    }).join("");
  }
  function selectPoll(id) {
    if (!getPoll(id)) return;
    selectedPollId = id;
    $("#poll-filter").value = "all";
    setView("explore");
    $("#featured-poll").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",block:"center"});
  }
  function submitVote(form) {
    const pollId = form.dataset.pollId;
    const poll = getPoll(pollId);
    if (!poll) { showToast("That poll could not be found."); return; }
    if (effectiveStatus(poll) !== "active") { showToast("Voting is not open for this poll."); renderAll(); return; }
    if (getBallot(pollId)) { showToast("A demo ballot has already been submitted for this poll in this browser."); renderAll(); return; }
    const selected = $$('input[name="vote-choice"]:checked', form).map(input => input.value);
    const max = poll.mode === "multiple" ? Math.max(1, Number(poll.maxSelections) || 1) : 1;
    if (!selected.length) { showToast("Choose at least one option before submitting."); return; }
    if (selected.length > max) { showToast(`Choose no more than ${max} option${max===1?"":"s"}.`); return; }
    const validIds = new Set(poll.options.map(option => option.id));
    if (selected.some(id => !validIds.has(id))) { showToast("One of those options is no longer available."); return; }
    // Demo-only behavior: this updates local browser state, not a trusted server database.
    selected.forEach(id => { const option = poll.options.find(item => item.id === id); option.votes = (Number(option.votes) || 0) + 1; });
    poll.totalBallots = (Number(poll.totalBallots) || 0) + 1;
    state.ballots.push({id:uid(),pollId,optionIds:selected,submittedAt:now().toISOString()});
    const persisted = saveState(); renderAll(); showToast(persisted ? "Your demo ballot has been recorded." : "Ballot recorded for this page session; browser storage is unavailable.");
  }
  function updateOptionRows() {
    const rows = $$(".admin-option-row", $("#admin-options"));
    rows.forEach((row,index) => {
      const letter = String.fromCharCode(65 + index);
      $(".option-index",row).textContent = letter;
      const input = $("input",row); input.setAttribute("aria-label",`Option ${letter}`); input.placeholder = index===0 ? "First option" : index===1 ? "Second option" : `Option ${letter}`;
      $(".remove-option",row).disabled = rows.length <= 2;
    });
    $("#add-option").disabled = rows.length >= 8;
    $("#add-option").style.opacity = rows.length >= 8 ? ".45" : "1";
  }
  function addOptionRow() {
    const rows = $$(".admin-option-row", $("#admin-options"));
    if (rows.length >= 8) return;
    const row = document.createElement("div"); row.className = "admin-option-row";
    row.innerHTML = '<span class="option-index"></span><input name="option" maxlength="90" placeholder="New option" required><button type="button" class="remove-option" aria-label="Remove option">×</button>';
    $("#admin-options").append(row); updateOptionRows(); $("input",row).focus();
  }
  function createPoll(event) {
    event.preventDefault();
    const form = event.currentTarget; const data = new FormData(form);
    const title = String(data.get("title") || "").trim(); const question = String(data.get("question") || "").trim();
    const options = data.getAll("option").map(value => String(value).trim()).filter(Boolean);
    const mode = data.get("mode"); const max = mode === "multiple" ? Number(data.get("limit")) || 2 : 1;
    const startRaw = String(data.get("starts") || ""); const endRaw = String(data.get("ends") || "");
    const startDate = startRaw ? new Date(startRaw) : now(); const endDate = endRaw ? new Date(endRaw) : null;
    let error = "";
    if (title.length < 3) error = "Add a poll title with at least 3 characters.";
    else if (question.length < 8) error = "Write a question with at least 8 characters.";
    else if (options.length < 2 || options.length > 8) error = "Add between 2 and 8 non-empty answer options.";
    else if (new Set(options.map(value => value.toLocaleLowerCase())).size !== options.length) error = "Each answer option must be unique.";
    else if (Number.isNaN(startDate.getTime())) error = "Choose a valid opening date.";
    else if (endDate && Number.isNaN(endDate.getTime())) error = "Choose a valid closing date.";
    else if (endDate && endDate <= startDate) error = "The closing time must be after the opening time.";
    const errorBox = $("#admin-error"); errorBox.textContent = error; errorBox.hidden = !error;
    if (error) return;
    const startsAt = startDate.toISOString(); const endsAt = endDate ? endDate.toISOString() : null;
    const poll = {id:uid(),title,question,description:String(data.get("description")||"").trim(),category:"COMMUNITY",mode,maxSelections:max,status:String(data.get("publication")||"active"),startsAt,endsAt,visibility:String(data.get("visibility")||"live"),totalBallots:0,options:options.map((label,index)=>({id:uid(),label,votes:0})),createdBy:"Local demo"};
    state.polls.unshift(poll); saveState(); form.reset(); $("#admin-options").innerHTML='<div class="admin-option-row"><span class="option-index">A</span><input name="option" aria-label="Option A" maxlength="90" placeholder="First option" required><button type="button" class="remove-option" aria-label="Remove option" disabled>×</button></div><div class="admin-option-row"><span class="option-index">B</span><input name="option" aria-label="Option B" maxlength="90" placeholder="Second option" required><button type="button" class="remove-option" aria-label="Remove option" disabled>×</button></div>';
    $("#new-limit").disabled = true; updateOptionRows(); selectedPollId = poll.id; renderAll(); showToast("Demo poll created in this browser.");
  }
  function resetDemo() {
    if (!window.confirm("Reset all local voting preview changes and restore the example polls?")) return;
    state = clone(seed); selectedPollId = state.polls.find(poll => effectiveStatus(poll) === "active")?.id || state.polls[0]?.id || null;
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* The page can still reset in memory. */ }
    setView("explore"); showToast("The preview has been reset to its example data.");
  }
  function managePoll(action,pollId) {
    const poll = getPoll(pollId); if (!poll) return;
    const transitions = {
      "pause-poll": ["active","paused"], "resume-poll": ["paused","active"], "close-poll": [["active","paused","upcoming"],"closed"],
      "archive-poll": ["closed","archived"], "publish-poll": [["draft","upcoming"],"active"]
    };
    const transition = transitions[action]; if (!transition) return;
    const current = effectiveStatus(poll); const allowed = Array.isArray(transition[0]) ? transition[0].includes(current) : transition[0] === current;
    if (!allowed) { showToast("That status change is not available."); return; }
    poll.status = transition[1]; saveState(); renderAll(); showToast(`Poll ${statusLabel(transition[1]).toLowerCase()} in this demo.`);
  }
  function handleClick(event) {
    const viewButton = event.target.closest("[data-view]");
    if (viewButton) { setView(viewButton.dataset.view); return; }
    const actionButton = event.target.closest("[data-action]");
    if (actionButton) {
      const action = actionButton.dataset.action; const pollId = actionButton.dataset.pollId;
      if (action === "reset-demo") { resetDemo(); return; }
      if (action === "select-poll") selectPoll(pollId);
      else if (action === "go-results") { setView("results"); }
      else if (action === "go-explore") setView("explore");
      else managePoll(action,pollId);
      return;
    }
    if (event.target.closest("#add-option")) { addOptionRow(); return; }
    const remove = event.target.closest(".remove-option");
    if (remove && !remove.disabled) { remove.closest(".admin-option-row").remove(); updateOptionRows(); }
  }
  function handleChange(event) {
    if (event.target.id === "poll-filter") renderPollList();
    if (event.target.id === "new-mode") {
      const multiple = event.target.value === "multiple"; $("#new-limit").disabled = !multiple;
    }
  }
  function handleSubmit(event) {
    if (event.target.id === "vote-form") { event.preventDefault(); submitVote(event.target); }
    if (event.target.id === "create-poll-form") createPoll(event);
  }
  function handleKeyboard(event) {
    const tab = event.target.closest(".view-tab");
    if (!tab || !["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
    const tabs = $$(".view-tab"); const index = tabs.indexOf(tab); let next = index;
    if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;
    event.preventDefault(); tabs[next].focus(); setView(tabs[next].dataset.view);
  }

  document.addEventListener("click",handleClick);
  document.addEventListener("change",handleChange);
  document.addEventListener("submit",handleSubmit);
  document.addEventListener("keydown",handleKeyboard);
  $("#new-mode").addEventListener("change",handleChange);
  updateOptionRows(); setView("explore");
})();

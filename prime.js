
/* VOIDPHANTOMS PRIME — interactions and live public repository intelligence */
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const compactDevice = window.matchMedia("(max-width: 760px)").matches ||
    (navigator.deviceMemory && navigator.deviceMemory <= 4);
  const state = { profile: null, repositories: [], mode: "push", toastTimer: 0 };
  const chart = $("#prime-chart");
  const chartWrap = $(".prime-chart-wrap");
  const tooltip = $("#prime-chart-tooltip");
  const summary = $("#prime-chart-summary");
  const rangeLabel = $("#prime-chart-range");
  const emptyState = $("#prime-chart-empty");
  const signalState = $("#prime-signal-state");
  const latestList = $("#prime-latest");
  const dialog = $("#command-dialog");
  const search = $("#command-search");
  const commandOptions = $$(".command-option", dialog || document);

  function notify(message) {
    const node = $("#prime-toast");
    if (!node) return;
    node.textContent = message;
    node.classList.add("is-visible");
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => node.classList.remove("is-visible"), 2400);
  }

  function formatCount(value) {
    return Number(value || 0).toLocaleString("en-US");
  }

  function relativeTime(value) {
    const timestamp = Date.parse(value || "");
    if (!Number.isFinite(timestamp)) return "date unavailable";
    const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86400000));
    if (days === 0) return "today";
    if (days === 1) return "1 day ago";
    if (days < 7) return days + " days ago";
    if (days < 30) return Math.floor(days / 7) + " weeks ago";
    return Math.floor(days / 30) + " months ago";
  }

  function aggregatePushes(repositories) {
    const now = Date.now();
    const bucketSize = 7 * 86400000;
    const buckets = Array.from({ length: 12 }, (_, i) => ({
      label: "W-" + String(11 - i).padStart(2, "0"),
      count: 0,
      range: ""
    }));
    buckets.forEach((bucket, i) => {
      const end = now - (11 - i) * bucketSize;
      const start = end - bucketSize;
      bucket.range = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(start)) +
        " – " + new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(end));
    });
    repositories.forEach(repo => {
      const time = Date.parse(repo.pushed_at || "");
      if (!Number.isFinite(time)) return;
      const age = Math.floor((now - time) / bucketSize);
      if (age >= 0 && age < 12) buckets[11 - age].count += 1;
    });
    return buckets;
  }

  function aggregateLanguages(repositories) {
    const counts = new Map();
    repositories.forEach(repo => {
      const language = repo.language || "Not specified";
      counts.set(language, (counts.get(language) || 0) + 1);
    });
    return [...counts.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);
  }

  function chartData() {
    return state.mode === "push"
      ? aggregatePushes(state.repositories)
      : aggregateLanguages(state.repositories);
  }

  function drawChart() {
    if (!chart) return;
    const rect = chart.getBoundingClientRect();
    if (rect.width < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, compactDevice ? 1.25 : 1.6);
    const width = rect.width;
    const height = rect.height || 170;
    chart.width = Math.round(width * dpr);
    chart.height = Math.round(height * dpr);
    const ctx = chart.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const data = chartData();
    const left = 8, right = 8, top = 15, bottom = 25;
    const plotW = width - left - right;
    const plotH = height - top - bottom;

    ctx.strokeStyle = "rgba(151,174,205,.12)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const y = top + (plotH / 3) * i;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(width - right, y);
      ctx.stroke();
    }

    if (!data.length || !state.repositories.length) {
      ctx.fillStyle = "rgba(164,183,207,.72)";
      ctx.font = "10px JetBrains Mono, monospace";
      ctx.fillText("Waiting for public GitHub data", left + 8, top + plotH / 2);
      if (emptyState) emptyState.textContent = "The chart appears when GitHub returns public repository data.";
      return;
    }
    if (emptyState) emptyState.textContent = state.mode === "push"
      ? "Each bar counts repositories whose latest public push fell within that week; this is not a commit count."
      : "Language distribution across the latest public repositories returned by GitHub.";

    const max = Math.max(1, ...data.map(item => item.count));
    const slot = plotW / data.length;
    const barW = Math.max(5, Math.min(22, slot * .53));
    const gradient = ctx.createLinearGradient(0, top, 0, top + plotH);
    gradient.addColorStop(0, state.mode === "push" ? "rgba(75,217,233,.94)" : "rgba(119,124,255,.94)");
    gradient.addColorStop(1, state.mode === "push" ? "rgba(75,217,233,.13)" : "rgba(119,124,255,.12)");

    data.forEach((item, i) => {
      const barH = Math.max(item.count ? 3 : 1, (item.count / max) * (plotH - 8));
      const x = left + i * slot + (slot - barW) / 2;
      const y = top + plotH - barH;
      ctx.fillStyle = gradient;
      ctx.beginPath();
      const radius = Math.min(4, barW / 2);
      if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, barW, barH, [radius, radius, 1, 1]);
      else ctx.rect(x, y, barW, barH);
      ctx.fill();
      if (item.count > 0) {
        ctx.fillStyle = "rgba(235,246,255,.84)";
        ctx.font = "8px JetBrains Mono, monospace";
        ctx.textAlign = "center";
        ctx.fillText(String(item.count), x + barW / 2, Math.max(9, y - 5));
      }
      if (state.mode === "push" && i % 2 === 0) {
        ctx.fillStyle = "rgba(141,160,184,.72)";
        ctx.font = "8px JetBrains Mono, monospace";
        ctx.textAlign = "center";
        ctx.fillText(item.label, left + i * slot + slot / 2, height - 7);
      }
    });

    if (summary) {
      summary.textContent = state.mode === "push"
        ? "Latest repository pushes"
        : "Languages in the public workspace";
    }
    if (rangeLabel) {
      rangeLabel.textContent = state.mode === "push"
        ? "12-WEEK WINDOW"
        : "LATEST " + state.repositories.length + " REPOSITORIES";
    }
  }

  function showTooltip(event) {
    if (!chart || !chartWrap || !tooltip || !state.repositories.length) return;
    const rect = chart.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    const data = chartData();
    if (!data.length) return;
    const index = Math.max(0, Math.min(data.length - 1, Math.floor((x / rect.width) * data.length)));
    const item = data[index];
    const title = state.mode === "push" ? item.range : item.label;
    tooltip.textContent = title + "  /  " + item.count + (state.mode === "push" ? " repositories" : " repos");
    tooltip.style.display = "block";
    const tooltipWidth = tooltip.offsetWidth || 150;
    tooltip.style.left = Math.min(Math.max(8, x + 12), Math.max(8, rect.width - tooltipWidth - 8)) + "px";
  }

  function renderLatest(repositories) {
    if (!latestList) return;
    latestList.replaceChildren();
    const latest = [...repositories]
      .filter(repo => repo.pushed_at)
      .sort((a, b) => Date.parse(b.pushed_at) - Date.parse(a.pushed_at))
      .slice(0, 3);
    if (!latest.length) {
      const li = document.createElement("li");
      li.textContent = "No recent public push timestamps returned.";
      latestList.append(li);
      return;
    }
    latest.forEach(repo => {
      const li = document.createElement("li");
      const link = document.createElement("a");
      link.href = typeof repo.html_url === "string" && repo.html_url.startsWith("https://github.com/")
        ? repo.html_url : "https://github.com/VoidPhantoms";
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = repo.name || "Public repository";
      const time = document.createElement("span");
      time.textContent = " · " + relativeTime(repo.pushed_at);
      li.append(link, time);
      latestList.append(li);
    });
  }


  // Signal Intelligence is rendered exclusively from the same public GitHub response.
  let signalMode = "snapshot";
  let signalDataUnavailable = false;
  const signalCanvas = $("#prime-signal-chart");
  const signalCanvasWrap = $(".prime-signal-chart-wrap");
  const signalTooltip = $("#prime-signal-tooltip");
  const signalCrosshair = $("#prime-signal-crosshair");

  function buildSignalData() {
    const repos = state.repositories.filter(repo => repo && repo.pushed_at && Number.isFinite(Date.parse(repo.pushed_at)));
    if (signalMode === "snapshot") {
      return [...repos].sort((a, b) => Date.parse(a.pushed_at) - Date.parse(b.pushed_at)).slice(-12).map(repo => ({
        label: repo.name || "Public repository",
        value: Math.max(0, (Date.now() - Date.parse(repo.pushed_at)) / 86400000),
        detail: "Last public push " + relativeTime(repo.pushed_at) + " · " + formatCount(repo.stargazers_count) + " stars"
      }));
    }
    const week = 7 * 86400000;
    const buckets = Array.from({ length: 12 }, (_, index) => {
      const end = Date.now() - (11 - index) * week;
      const start = end - week;
      return { label: new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(start)), value: 0, secondary: 0, detail: "" };
    });
    state.repositories.forEach(repo => {
      const pushed = Date.parse(repo.pushed_at || "");
      const created = Date.parse(repo.created_at || "");
      if (Number.isFinite(pushed)) {
        const age = Math.floor((Date.now() - pushed) / week);
        if (age >= 0 && age < 12) buckets[11 - age].value += 1;
      }
      if (Number.isFinite(created)) {
        const age = Math.floor((Date.now() - created) / week);
        if (age >= 0 && age < 12) buckets[11 - age].secondary += 1;
      }
    });
    buckets.forEach(bucket => { bucket.detail = bucket.value + " repositories with a latest push · " + bucket.secondary + " repositories created"; });
    return buckets;
  }

  function drawSignalChart() {
    if (!signalCanvas) return;
    const rect = signalCanvas.getBoundingClientRect();
    if (rect.width < 2) return;
    const width = rect.width, height = rect.height || 205;
    const dpr = Math.min(window.devicePixelRatio || 1, compactDevice ? 1.25 : 1.6);
    signalCanvas.width = Math.round(width * dpr);
    signalCanvas.height = Math.round(height * dpr);
    const ctx = signalCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const data = buildSignalData();
    const left = 28, right = 14, top = 14, bottom = 27;
    const plotW = width - left - right, plotH = height - top - bottom;
    ctx.strokeStyle = "rgba(151,174,205,.13)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const y = top + (plotH / 3) * i;
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(width - right, y); ctx.stroke();
    }
    if (signalDataUnavailable || !state.repositories.length || !data.length) {
      ctx.fillStyle = "rgba(164,183,207,.76)";
      ctx.font = "10px JetBrains Mono, monospace";
      ctx.fillText(signalDataUnavailable ? "Public GitHub data unavailable" : "Waiting for public repository data", left + 4, top + plotH / 2);
      return;
    }
    const maxVal = Math.max(1, ...data.map(item => Math.max(item.value, item.secondary || 0)));
    const xFor = index => left + (data.length < 2 ? plotW / 2 : (index / (data.length - 1)) * plotW);
    const yFor = value => top + plotH - (value / maxVal) * (plotH - 7);
    const drawLine = (key, color, fillColor) => {
      const points = data.map((item, index) => ({ x: xFor(index), y: yFor(item[key] || 0) }));
      if (points.length === 1) {
        ctx.beginPath(); ctx.arc(points[0].x, points[0].y, 3, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); return;
      }
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let index = 0; index < points.length - 1; index++) {
        const p0 = points[Math.max(0, index - 1)];
        const p1 = points[index];
        const p2 = points[index + 1];
        const p3 = points[Math.min(points.length - 1, index + 2)];
        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2.y - (p3.y - p1.y) / 6;
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
      }
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
      if (fillColor) {
        const last = points[points.length - 1], first = points[0];
        ctx.lineTo(last.x, top + plotH); ctx.lineTo(first.x, top + plotH); ctx.closePath();
        const grad = ctx.createLinearGradient(0, top, 0, top + plotH);
        grad.addColorStop(0, fillColor); grad.addColorStop(1, "rgba(75,217,233,0)");
        ctx.fillStyle = grad; ctx.fill();
      }
      points.forEach(point => {
        ctx.beginPath(); ctx.arc(point.x, point.y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.fill();
      });
    };
    if (signalMode === "snapshot") drawLine("value", "#4bd9e9", "rgba(75,217,233,.19)");
    else {
      drawLine("value", "#4bd9e9", "rgba(75,217,233,.10)");
      drawLine("secondary", "#9292ff", null);
    }
    ctx.fillStyle = "rgba(141,160,184,.72)";
    ctx.font = "8px JetBrains Mono, monospace";
    ctx.textAlign = "left";
    ctx.fillText(signalMode === "snapshot" ? "OLDER" : "12 WEEKS AGO", left, height - 8);
    ctx.textAlign = "right";
    ctx.fillText(signalMode === "snapshot" ? "NEWEST" : "CURRENT WEEK", width - right, height - 8);
  }

  function updateSignalSummary() {
    const repos = state.repositories;
    const languages = new Map();
    repos.forEach(repo => {
      const name = repo.language;
      if (name) languages.set(name, (languages.get(name) || 0) + 1);
    });
    const topLanguage = [...languages.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "—";
    const latest = repos.map(repo => Date.parse(repo.pushed_at || "")).filter(Number.isFinite).sort((a, b) => b - a)[0];
    const set = (selector, value) => { const node = $(selector); if (node) node.textContent = value; };
    set("#prime-signal-repo-count", formatCount(repos.length));
    set("#prime-signal-language-count", formatCount(languages.size));
    set("#prime-signal-top-language", topLanguage);
    set("#prime-signal-last-push", latest ? "LATEST PUSH / " + relativeTime(new Date(latest).toISOString()) : "LATEST PUSH / NOT RETURNED");
    set("#prime-decision-repo-count", formatCount(repos.length));
  }

  function showSignalTooltip(event) {
    if (!signalCanvas || !signalTooltip || !signalCanvasWrap) return;
    const rect = signalCanvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    const data = buildSignalData();
    if (!data.length) return;
    const index = Math.max(0, Math.min(data.length - 1, Math.round((x / rect.width) * (data.length - 1))));
    const item = data[index];
    const repo = state.repositories.find(entry => entry.name === item.label);
    signalTooltip.textContent = item.label + " / " + (signalMode === "snapshot"
      ? item.value.toFixed(1) + " days since push · " + formatCount(repo?.stargazers_count || 0) + " stars"
      : item.detail);
    signalTooltip.style.display = "block";
    const tipWidth = signalTooltip.offsetWidth || 170;
    signalTooltip.style.left = Math.min(Math.max(8, x + 10), Math.max(8, rect.width - tipWidth - 8)) + "px";
    if (signalCrosshair) {
      signalCrosshair.style.display = "block";
      signalCrosshair.style.left = x + "px";
    }
  }

  if (signalCanvas) {
    signalCanvas.addEventListener("pointermove", showSignalTooltip, { passive: true });
    signalCanvas.addEventListener("pointerleave", () => {
      if (signalTooltip) signalTooltip.style.display = "none";
      if (signalCrosshair) signalCrosshair.style.display = "none";
    }, { passive: true });
    const signalResize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(drawSignalChart) : null;
    signalResize?.observe(signalCanvasWrap || signalCanvas);
    window.addEventListener("resize", drawSignalChart, { passive: true });
    window.addEventListener("pagehide", () => signalResize?.disconnect(), { once: true });
    drawSignalChart();
  }

  $$("[data-signal-mode]").forEach(button => {
    button.addEventListener("click", () => {
      signalMode = button.dataset.signalMode === "history" ? "history" : "snapshot";
      $$("[data-signal-mode]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      const caption = $("#prime-signal-chart-caption");
      const range = $("#prime-signal-chart-range");
      const legendA = $("#prime-signal-legend-a");
      const legendB = $("#prime-signal-legend-b");
      const note = $("#prime-signal-chart-note");
      if (signalMode === "snapshot") {
        if (caption) caption.textContent = "Repository push recency";
        if (range) range.textContent = "LATEST SNAPSHOT";
        if (legendA) legendA.textContent = "DAYS SINCE LAST PUSH";
        if (legendB) legendB.textContent = "PUBLIC REPOSITORIES";
        if (note) note.textContent = "Each point represents one of the latest 12 repositories with a public push timestamp.";
      } else {
        if (caption) caption.textContent = "Weekly repository events";
        if (range) range.textContent = "12-WEEK HISTORY";
        if (legendA) legendA.textContent = "REPOSITORIES WITH A PUSH";
        if (legendB) legendB.textContent = "REPOSITORIES CREATED";
        if (note) note.textContent = "Counts are based on repository timestamps; they are not individual commit totals.";
      }
      if (signalTooltip) signalTooltip.style.display = "none";
      drawSignalChart();
    });
  });

  $$("[data-queue-action]").forEach(button => {
    button.addEventListener("click", () => {
      const queueId = button.dataset.queueId;
      const action = button.dataset.queueAction;
      const item = $('.prime-queue-item[data-queue-id="' + queueId + '"]');
      if (!item || !["review", "execute"].includes(action)) return;
      const status = $("[data-queue-status]", item);
      const title = $("h4", item)?.textContent || "Queue item";
      const feedback = $("#prime-queue-feedback");
      const nextStatus = action === "review" ? "REVIEW OPEN" : "DEMO EXECUTED";
      if (status) status.textContent = nextStatus;
      item.dataset.queueState = action;
      if (feedback) feedback.textContent = action === "review"
        ? title + " selected for local review."
        : title + " marked complete in this local demonstration. No external task was executed.";
      notify(action === "review" ? "Local demo: review opened." : "Local demo: item marked complete.");
    });
  });

  function applyGithubData(detail) {
    if (!detail || !Array.isArray(detail.repositories)) return;
    state.profile = detail.profile || null;
    state.repositories = detail.repositories.filter(repo => repo && !repo.private);
    const profile = state.profile || {};
    const metrics = {
      repos: profile.public_repos ?? state.repositories.length,
      stars: state.repositories.reduce((sum, repo) => sum + Number(repo.stargazers_count || 0), 0),
      followers: profile.followers ?? 0
    };
    $$("[data-prime-metric]").forEach(node => {
      const key = node.dataset.primeMetric;
      if (Object.prototype.hasOwnProperty.call(metrics, key)) {
        node.textContent = formatCount(metrics[key]);
      }
    });
    if (signalState) {
      signalState.textContent = "PUBLIC DATA";
      signalState.className = "good";
    }
    const avatar = $("#prime-avatar-image");
    if (avatar && typeof profile.avatar_url === "string" && profile.avatar_url.startsWith("https://")) {
      avatar.src = profile.avatar_url;
    }
    const sync = $("#prime-last-sync");
    if (sync) sync.textContent = "LAST SYNC / " + new Date().toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" });
    renderLatest(state.repositories);
    signalDataUnavailable = false;
    updateSignalSummary();
    drawSignalChart();
    drawChart();
  }

  window.addEventListener("vp:github-data", event => applyGithubData(event.detail));
  window.addEventListener("vp:github-data-error", () => {
    signalDataUnavailable = true;
    drawSignalChart();
    if (signalState) {
      signalState.textContent = "UNAVAILABLE";
      signalState.className = "neutral";
    }
    if (summary) summary.textContent = "Public GitHub data is temporarily unavailable";
    drawChart();
  });

  if (chart) {
    chart.addEventListener("pointermove", showTooltip, { passive: true });
    chart.addEventListener("pointerleave", () => { if (tooltip) tooltip.style.display = "none"; }, { passive: true });
    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => drawChart())
      : null;
    observer?.observe(chartWrap || chart);
    window.addEventListener("resize", drawChart, { passive: true });
    drawChart();
  }

  $$("[data-chart-mode]").forEach(button => {
    button.addEventListener("click", () => {
      state.mode = button.dataset.chartMode === "languages" ? "languages" : "push";
      $$("[data-chart-mode]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      drawChart();
      notify(state.mode === "push" ? "Showing public push history." : "Showing repository language mix.");
    });
  });

  $$("[data-stack-toggle]").forEach(button => {
    button.addEventListener("click", () => {
      const stack = $(".prime-stack-scene");
      if (!stack) return;
      const expanded = stack.classList.toggle("is-exploded");
      button.setAttribute("aria-expanded", String(expanded));
      button.textContent = expanded ? "Collapse layers" : "Separate layers";
      notify(expanded ? "Architecture layers separated." : "Architecture layers aligned.");
    });
  });

  const graphDetails = {
    plan: "Planning turns an open-ended idea into a bounded system with explicit goals, constraints and acceptance criteria.",
    tools: "Tools connect the system to real files, APIs and interfaces with scoped permissions and observable outcomes.",
    eval: "Evaluation checks behavior, edge cases and regressions before a change is considered ready."
  };
  $$("[data-graph-node]").forEach(button => {
    button.addEventListener("click", () => {
      $$("[data-graph-node]").forEach(item => item.classList.toggle("is-active", item === button));
      const caption = $("#prime-graph-caption");
      if (caption) caption.textContent = graphDetails[button.dataset.graphNode] || "A connected part of the engineering workflow.";
      notify(button.getAttribute("aria-label") || "Graph node selected.");
    });
  });

  $$("[data-tilt]").forEach(element => {
    if (reducedMotion || compactDevice || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    element.addEventListener("pointermove", event => {
      const rect = element.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - .5;
      const y = (event.clientY - rect.top) / rect.height - .5;
      element.style.setProperty("--tilt-x", (x * 8).toFixed(2) + "deg");
      element.style.setProperty("--tilt-y", (-y * 7).toFixed(2) + "deg");
    }, { passive: true });
    element.addEventListener("pointerleave", () => {
      element.style.setProperty("--tilt-x", "0deg");
      element.style.setProperty("--tilt-y", "0deg");
    }, { passive: true });
  });

  function openCommandPalette() {
    if (!dialog || typeof dialog.showModal !== "function") {
      $("#systems")?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
      return;
    }
    if (!dialog.open) dialog.showModal();
    if (search) {
      search.value = "";
      filterCommands("");
      window.setTimeout(() => search.focus(), 0);
    }
  }

  function closeCommandPalette() {
    if (dialog?.open) dialog.close();
  }

  function filterCommands(query) {
    const term = String(query || "").trim().toLowerCase();
    let visible = 0;
    commandOptions.forEach(option => {
      const match = !term || (option.dataset.search || option.textContent).toLowerCase().includes(term);
      option.hidden = !match;
      if (match) visible++;
    });
    const empty = $("#command-no-results");
    if (empty) empty.hidden = visible !== 0;
  }

  $("#command-open")?.addEventListener("click", openCommandPalette);
  $("#command-close")?.addEventListener("click", closeCommandPalette);
  search?.addEventListener("input", () => filterCommands(search.value));
  commandOptions.forEach(option => {
    option.addEventListener("click", () => {
      const target = option.dataset.commandTarget;
      closeCommandPalette();
      if (target) {
        const node = $(target);
        node?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
        notify("Opened " + option.dataset.search + ".");
      } else if (option.dataset.commandAction === "github") {
        window.open("https://github.com/VoidPhantoms", "_blank", "noopener,noreferrer");
        notify("Opening the public GitHub profile.");
      }
    });
  });
  dialog?.addEventListener("click", event => {
    if (event.target === dialog) closeCommandPalette();
  });
  document.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openCommandPalette();
    }
  });

  // Lightweight particle field. It pauses off-screen and when the tab is hidden.
  const fieldCanvas = $("#prime-field");
  if (fieldCanvas) {
    const ctx = fieldCanvas.getContext("2d");
    let width = 0, height = 0, particles = [], frame = 0, inView = true;
    let pointer = { x: -1000, y: -1000 };
    const count = compactDevice ? 42 : 84;
    let seed = 81473;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    function resizeField() {
      const rect = fieldCanvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, compactDevice ? 1.2 : 1.5);
      fieldCanvas.width = Math.round(width * dpr);
      fieldCanvas.height = Math.round(height * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = Array.from({ length: count }, () => ({
        x: random() * width, y: random() * height,
        vx: (random() - .5) * .24, vy: (random() - .5) * .24,
        radius: .8 + random() * 1.5
      }));
      drawField();
    }
    function drawField() {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      const gradient = ctx.createRadialGradient(width * .5, height * .45, 5, width * .5, height * .45, Math.max(width, height) * .7);
      gradient.addColorStop(0, "rgba(23,84,121,.22)");
      gradient.addColorStop(1, "rgba(7,12,22,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      particles.forEach((p, i) => {
        if (!reducedMotion && inView && !document.hidden) {
          p.x += p.vx;
          p.y += p.vy;
          const dx = pointer.x - p.x, dy = pointer.y - p.y;
          const distance = Math.hypot(dx, dy);
          if (distance < 95) {
            p.vx -= dx * .000025;
            p.vy -= dy * .000025;
          }
          p.vx *= .999;
          p.vy *= .999;
          if (p.x < -4) p.x = width + 4;
          if (p.x > width + 4) p.x = -4;
          if (p.y < -4) p.y = height + 4;
          if (p.y > height + 4) p.y = -4;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = i % 5 === 0 ? "rgba(166,166,255,.78)" : "rgba(106,224,239,.72)";
        ctx.fill();
      });
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const a = particles[i], b = particles[j];
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          if (distance < 76) {
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = "rgba(87,174,211," + ((1 - distance / 76) * .21).toFixed(3) + ")";
            ctx.lineWidth = .7;
            ctx.stroke();
          }
        }
      }
    }
    function tick() {
      if (document.hidden || !inView || reducedMotion) {
        frame = 0;
        drawField();
        return;
      }
      drawField();
      frame = window.requestAnimationFrame(tick);
    }
    fieldCanvas.addEventListener("pointermove", event => {
      const rect = fieldCanvas.getBoundingClientRect();
      pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }, { passive: true });
    fieldCanvas.addEventListener("pointerleave", () => { pointer = { x: -1000, y: -1000 }; }, { passive: true });
    const fieldObserver = "IntersectionObserver" in window
      ? new IntersectionObserver(entries => {
          inView = entries[0].isIntersecting;
          if (inView && !frame && !reducedMotion && !document.hidden) frame = requestAnimationFrame(tick);
          if (!inView && frame) { cancelAnimationFrame(frame); frame = 0; }
          if (!inView) drawField();
        }, { threshold: .08 })
      : null;
    fieldObserver?.observe(fieldCanvas);
    resizeField();
    if (!reducedMotion && !frame) frame = requestAnimationFrame(tick);
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resizeField) : null;
    resizeObserver?.observe(fieldCanvas);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && frame) { cancelAnimationFrame(frame); frame = 0; }
      if (!document.hidden && inView && !reducedMotion && !frame) frame = requestAnimationFrame(tick);
    });
    window.addEventListener("pagehide", () => {
      if (frame) cancelAnimationFrame(frame);
      fieldObserver?.disconnect();
      resizeObserver?.disconnect();
    }, { once: true });
  }

  // One deliberate entrance reveal for the new sections.
  if (!reducedMotion && "IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: .08 });
    $$(".prime-reveal").forEach(node => revealObserver.observe(node));
  } else {
    $$(".prime-reveal").forEach(node => node.classList.add("is-visible"));
  }
})();

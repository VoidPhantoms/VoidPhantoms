
/* VOIDPHANTOMS PRIME — interactions and live public repository intelligence */
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const compactDevice = window.matchMedia("(max-width: 760px)").matches ||
    (navigator.deviceMemory && navigator.deviceMemory <= 4);
  const state = { profile: null, repositories: [], commitSummary: null, mode: "commits", hoverIndex: -1, toastTimer: 0 };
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

  function aggregateCommits(summary) {
    if (!summary || !Array.isArray(summary.items)) return [];
    const week = 7 * 86400000;
    const now = new Date();
    const currentWeekStart = Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(),
      now.getUTCDate() - ((now.getUTCDay() + 6) % 7)
    );
    const firstWeekStart = currentWeekStart - 11 * week;
    const buckets = Array.from({ length: 12 }, (_, index) => {
      const start = firstWeekStart + index * week;
      const end = start + week;
      const formatter = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
      return {
        label: formatter.format(new Date(start)),
        range: formatter.format(new Date(start)) + " – " +
          formatter.format(new Date(end - 1)),
        count: 0
      };
    });
    summary.items.forEach(commit => {
      const time = Date.parse(commit.date || "");
      if (!Number.isFinite(time) || time < firstWeekStart || time >= currentWeekStart + week) return;
      const index = Math.floor((time - firstWeekStart) / week);
      if (index >= 0 && index < buckets.length) buckets[index].count += 1;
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
    return state.mode === "commits"
      ? aggregateCommits(state.commitSummary)
      : aggregateLanguages(state.repositories);
  }

  function drawChart() {
    if (!chart) return;
    const rect = chart.getBoundingClientRect();
    if (rect.width < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, compactDevice ? 1.25 : 1.6);
    const width = rect.width;
    const height = rect.height || 210;
    chart.width = Math.round(width * dpr);
    chart.height = Math.round(height * dpr);
    const ctx = chart.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const isCommits = state.mode === "commits";
    const data = chartData();
    const left = 36, right = 16, top = 20, bottom = 31;
    const plotW = Math.max(1, width - left - right);
    const plotH = Math.max(1, height - top - bottom);
    const maxValue = Math.max(1, ...data.map(item => item.count));
    const scaleMax = Math.max(4, Math.ceil(maxValue / 4) * 4);
    const yFor = value => top + plotH - (value / scaleMax) * plotH;
    const xFor = index => left + (data.length <= 1 ? plotW / 2 : index / (data.length - 1) * plotW);

    const background = ctx.createLinearGradient(0, top, 0, height);
    background.addColorStop(0, "rgba(179,139,255,.065)");
    background.addColorStop(1, "rgba(255,182,116,.012)");
    ctx.fillStyle = background;
    ctx.fillRect(left, top, plotW, plotH);

    ctx.font = "8px JetBrains Mono, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let tick = 0; tick <= 4; tick++) {
      const value = scaleMax - (scaleMax / 4) * tick;
      const y = top + (plotH / 4) * tick;
      ctx.strokeStyle = tick === 4 ? "rgba(196,174,225,.24)" : "rgba(191,165,255,.105)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, Math.round(y) + .5);
      ctx.lineTo(width - right, Math.round(y) + .5);
      ctx.stroke();
      ctx.fillStyle = "rgba(191,179,207,.68)";
      ctx.fillText(String(Math.round(value)), left - 9, y);
    }

    if (isCommits && !state.commitSummary) {
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(213,198,232,.78)";
      ctx.font = "10px JetBrains Mono, monospace";
      ctx.fillText("GitHub commit data unavailable", left + 8, top + plotH / 2);
      if (summary) summary.textContent = "Commit search unavailable";
      if (rangeLabel) rangeLabel.textContent = "NO LIVE COMMIT DATA";
      if (emptyState) emptyState.textContent = "GitHub's public commit search could not be reached. Repository and project data remain available.";
      return;
    }

    if (isCommits && emptyState) {
      const count = state.commitSummary?.items?.length || 0;
      const incomplete = state.commitSummary?.incomplete === true;
      const limited = (state.commitSummary?.totalCount || 0) > count;
      emptyState.textContent = incomplete
        ? "GitHub marked this commit search incomplete. The curve uses only returned records, and the all-time total is withheld."
        : limited
          ? "The curve groups the latest " + formatCount(count) + " matching commit records returned by GitHub into weeks. The total above counts matching public default-branch commits."
          : "The curve groups all " + formatCount(count) + " matching public default-branch commit records returned by GitHub into weeks.";
    } else if (emptyState) {
      emptyState.textContent = "Language distribution across the latest public repositories returned by GitHub.";
    }

    if (data.length && isCommits) {
      const points = data.map((item, index) => ({ x: xFor(index), y: yFor(item.count), value: item.count, index }));
      const linePath = () => {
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
      };

      linePath();
      ctx.lineTo(points[points.length - 1].x, top + plotH);
      ctx.lineTo(points[0].x, top + plotH);
      ctx.closePath();
      const area = ctx.createLinearGradient(0, top, 0, top + plotH);
      area.addColorStop(0, "rgba(191,165,255,.34)");
      area.addColorStop(.62, "rgba(202,153,255,.12)");
      area.addColorStop(1, "rgba(255,183,116,.015)");
      ctx.fillStyle = area;
      ctx.fill();

      linePath();
      const stroke = ctx.createLinearGradient(left, 0, width - right, 0);
      stroke.addColorStop(0, "#BFA5FF");
      stroke.addColorStop(.58, "#D9A0FF");
      stroke.addColorStop(1, "#FFC27D");
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.7;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(191,165,255,.52)";
      ctx.shadowBlur = 13;
      ctx.stroke();
      ctx.restore();

      points.forEach(point => {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(191,165,255,.13)";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(point.x, point.y, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = "#F5EFFF";
        ctx.fill();
        if (point.value > 0 && point.index % 2 === 0) {
          ctx.fillStyle = "rgba(235,224,255,.83)";
          ctx.font = "8px JetBrains Mono, monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText(String(point.value), point.x, Math.max(top + 8, point.y - 8));
        }
      });

      if (state.hoverIndex >= 0 && state.hoverIndex < points.length) {
        const point = points[state.hoverIndex];
        ctx.save();
        ctx.strokeStyle = "rgba(244,220,255,.52)";
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        ctx.moveTo(point.x, top);
        ctx.lineTo(point.x, top + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(point.x, point.y, 7, 0, Math.PI * 2);
        ctx.strokeStyle = "#FFC27D";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = "rgba(161,147,183,.78)";
      ctx.font = "8px JetBrains Mono, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      data.forEach((item, index) => {
        if (index % 2 === 0) ctx.fillText(item.label, xFor(index), height - 8);
      });
      if (summary) summary.textContent = "Weekly public default-branch commits attributed to @VoidPhantoms";
      if (rangeLabel) rangeLabel.textContent = "12-WEEK HISTORY";
    } else if (data.length) {
      const labelWidth = Math.min(86, Math.max(64, width * .22));
      const barLeft = left + labelWidth;
      const barWidth = Math.max(1, width - barLeft - right);
      const rowH = plotH / data.length;
      data.forEach((item, index) => {
        const y = top + rowH * index + rowH * .22;
        const h = Math.max(5, rowH * .56);
        const w = item.count / Math.max(1, ...data.map(entry => entry.count)) * barWidth;
        ctx.fillStyle = "rgba(255,255,255,.045)";
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") ctx.roundRect(barLeft, y, barWidth, h, 5);
        else ctx.rect(barLeft, y, barWidth, h);
        ctx.fill();
        const barGradient = ctx.createLinearGradient(barLeft, y, barLeft + Math.max(1, w), y);
        barGradient.addColorStop(0, "#D9A0FF");
        barGradient.addColorStop(1, "#FFC27D");
        ctx.fillStyle = barGradient;
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") ctx.roundRect(barLeft, y, Math.max(item.count ? 3 : 0, w), h, 5);
        else ctx.rect(barLeft, y, Math.max(item.count ? 3 : 0, w), h);
        ctx.fill();
        ctx.textBaseline = "middle";
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(224,216,239,.88)";
        ctx.font = "8px JetBrains Mono, monospace";
        ctx.fillText(item.label, barLeft - 10, y + h / 2);
        ctx.textAlign = "left";
        ctx.fillStyle = "#F6EFFF";
        ctx.fillText(String(item.count), Math.min(width - right - 13, barLeft + w + 7), y + h / 2);
      });
      if (summary) summary.textContent = "Language mix across public repositories";
      if (rangeLabel) rangeLabel.textContent = formatCount(state.repositories.length) + " REPOSITORIES";
    } else if (!data.length) {
      ctx.fillStyle = "rgba(211,198,232,.72)";
      ctx.font = "10px JetBrains Mono, monospace";
      ctx.textAlign = "left";
      ctx.fillText(isCommits ? "No public commits found in this period" : "No language metadata returned", left + 8, top + plotH / 2);
    }
  }

  function showTooltip(event) {
    if (!chart || !chartWrap || !tooltip) return;
    const rect = chart.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    const data = chartData();
    if (!data.length || rect.width <= 0) return;
    const left = 36, right = 16;
    const ratio = Math.max(0, Math.min(1, (x - left) / Math.max(1, rect.width - left - right)));
    const index = state.mode === "commits"
      ? Math.max(0, Math.min(data.length - 1, Math.round(ratio * (data.length - 1))))
      : Math.max(0, Math.min(data.length - 1, Math.floor(ratio * data.length)));
    const item = data[index];
    state.hoverIndex = state.mode === "commits" ? index : -1;
    tooltip.textContent = state.mode === "commits"
      ? item.range + "  /  " + formatCount(item.count) + " commits"
      : item.label + "  /  " + formatCount(item.count) + " repositories";
    tooltip.style.display = "block";
    const tooltipWidth = tooltip.offsetWidth || 180;
    tooltip.style.left = Math.min(Math.max(8, x + 12), Math.max(8, rect.width - tooltipWidth - 8)) + "px";
    drawChart();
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
        grad.addColorStop(0, fillColor); grad.addColorStop(1, "rgba(192,165,255,0)");
        ctx.fillStyle = grad; ctx.fill();
      }
      points.forEach(point => {
        ctx.beginPath(); ctx.arc(point.x, point.y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.fill();
      });
    };
    if (signalMode === "snapshot") drawLine("value", "#c0a5ff", "rgba(192,165,255,.19)");
    else {
      drawLine("value", "#c0a5ff", "rgba(192,165,255,.10)");
      drawLine("secondary", "#e4b4ff", null);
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

  function updateCommitTotal() {
    const count = $("#prime-commit-total");
    const note = $("#prime-commit-total-note");
    const summaryData = state.commitSummary;
    const valid = summaryData && !summaryData.incomplete && Number.isInteger(summaryData.totalCount);
    if (count) count.textContent = valid ? formatCount(summaryData.totalCount) : "—";
    if (note) {
      if (!summaryData) note.textContent = "GitHub public commit search unavailable";
      else if (summaryData.incomplete) note.textContent = "GitHub returned an incomplete search; total withheld";
      else note.textContent = "Commits attributed to @VoidPhantoms · public default branches";
    }
  }

  function applyGithubData(detail) {
    if (!detail || !Array.isArray(detail.repositories)) return;
    state.profile = detail.profile || null;
    state.repositories = detail.repositories.filter(repo => repo && !repo.private);
    state.commitSummary = detail.commitSummary || null;
    state.hoverIndex = -1;
    updateCommitTotal();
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
    state.commitSummary = null;
    updateCommitTotal();
    drawChart();
  });

  if (chart) {
    chart.addEventListener("pointermove", showTooltip, { passive: true });
    chart.addEventListener("pointerleave", () => {
      state.hoverIndex = -1;
      if (tooltip) tooltip.style.display = "none";
      drawChart();
    }, { passive: true });
    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => drawChart())
      : null;
    observer?.observe(chartWrap || chart);
    window.addEventListener("resize", drawChart, { passive: true });
    drawChart();
  }

  $$("[data-chart-mode]").forEach(button => {
    button.addEventListener("click", () => {
      state.mode = button.dataset.chartMode === "languages" ? "languages" : "commits";
      state.hoverIndex = -1;
      if (tooltip) tooltip.style.display = "none";
      $$("[data-chart-mode]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      drawChart();
      notify(state.mode === "commits" ? "Showing public commit history." : "Showing repository language mix.");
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
      gradient.addColorStop(0, "rgba(116,78,151,.24)");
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
        ctx.fillStyle = i % 5 === 0 ? "rgba(255,191,128,.78)" : "rgba(192,165,255,.74)";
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
            ctx.strokeStyle = "rgba(166,127,205," + ((1 - distance / 76) * .24).toFixed(3) + ")";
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


  // Local Tic-Tac-Toe: accessible two-player mode and perfect-play computer opponent.
  const gameRoot = $("#games");
  if (gameRoot) {
    const gameState = {
      board: Array(9).fill(""),
      mode: "computer",
      human: "X",
      turn: "X",
      finished: false,
      waiting: false,
      winner: "",
      winningCells: [],
      scores: { X: 0, O: 0, draws: 0 },
      timer: 0
    };
    const cellNames = ["Top left","Top middle","Top right","Middle left","Centre","Middle right","Bottom left","Bottom middle","Bottom right"];
    const winningLines = [
      [0,1,2],[3,4,5],[6,7,8],
      [0,3,6],[1,4,7],[2,5,8],
      [0,4,8],[2,4,6]
    ];
    const cells = $$("[data-game-cell]", gameRoot);
    const gameStatus = $("#prime-game-status", gameRoot);
    const scoreX = $("#prime-game-wins-x", gameRoot);
    const scoreO = $("#prime-game-wins-o", gameRoot);
    const scoreDraws = $("#prime-game-draws", gameRoot);
    const labelX = $("#prime-game-label-x", gameRoot);
    const labelO = $("#prime-game-label-o", gameRoot);
    const scoreCardX = $("#prime-game-score-x", gameRoot);
    const scoreCardO = $("#prime-game-score-o", gameRoot);
    const sideControl = $("#prime-game-side-control", gameRoot);

    function getWinningLine(board) {
      for (const line of winningLines) {
        const mark = board[line[0]];
        if (mark && mark === board[line[1]] && mark === board[line[2]]) {
          return { mark, cells: line };
        }
      }
      return null;
    }

    function minimax(board, turn, depth, aiMark, humanMark) {
      const result = getWinningLine(board);
      if (result?.mark === aiMark) return 10 - depth;
      if (result?.mark === humanMark) return depth - 10;
      const available = board.map((mark, index) => mark ? -1 : index).filter(index => index >= 0);
      if (!available.length) return 0;
      const maximizing = turn === aiMark;
      let best = maximizing ? -Infinity : Infinity;
      for (const index of available) {
        board[index] = turn;
        const value = minimax(board, turn === "X" ? "O" : "X", depth + 1, aiMark, humanMark);
        board[index] = "";
        best = maximizing ? Math.max(best, value) : Math.min(best, value);
      }
      return best;
    }

    function chooseComputerMove() {
      const aiMark = gameState.human === "X" ? "O" : "X";
      const humanMark = gameState.human;
      let bestScore = -Infinity;
      const bestMoves = [];
      // Prefer the centre, then corners, when several moves are equally strong.
      const preference = [4,0,2,6,8,1,3,5,7];
      for (const index of preference) {
        if (gameState.board[index]) continue;
        gameState.board[index] = aiMark;
        const score = minimax(gameState.board, humanMark, 1, aiMark, humanMark);
        gameState.board[index] = "";
        if (score > bestScore) {
          bestScore = score;
          bestMoves.length = 0;
          bestMoves.push(index);
        } else if (score === bestScore) {
          bestMoves.push(index);
        }
      }
      return bestMoves[0] ?? -1;
    }

    function renderGame(message) {
      cells.forEach((cell, index) => {
        const mark = gameState.board[index];
        cell.textContent = mark;
        cell.classList.toggle("mark-x", mark === "X");
        cell.classList.toggle("mark-o", mark === "O");
        cell.classList.toggle("is-winner", gameState.winningCells.includes(index));
        cell.setAttribute("aria-label", cellNames[index] + ", " + (mark || "empty"));
        cell.disabled = Boolean(mark) || gameState.finished || gameState.waiting ||
          (gameState.mode === "computer" && gameState.turn !== gameState.human);
      });
      if (scoreX) scoreX.textContent = String(gameState.scores.X);
      if (scoreO) scoreO.textContent = String(gameState.scores.O);
      if (scoreDraws) scoreDraws.textContent = String(gameState.scores.draws);
      if (labelX) labelX.textContent = gameState.mode === "computer"
        ? (gameState.human === "X" ? "YOU / X" : "CPU / X")
        : "PLAYER X";
      if (labelO) labelO.textContent = gameState.mode === "computer"
        ? (gameState.human === "O" ? "YOU / O" : "CPU / O")
        : "PLAYER O";
      scoreCardX?.classList.toggle("is-current", !gameState.finished && gameState.turn === "X");
      scoreCardO?.classList.toggle("is-current", !gameState.finished && gameState.turn === "O");
      if (gameStatus && message) gameStatus.textContent = message;
      const live = $(".prime-game-live", gameRoot);
      if (live) live.innerHTML = gameState.finished ? '<i aria-hidden="true"></i> ROUND COMPLETE' :
        gameState.waiting ? '<i aria-hidden="true"></i> THINKING' : '<i aria-hidden="true"></i> IN PLAY';
    }

    function scheduleComputerMove() {
      if (gameState.mode !== "computer" || gameState.finished ||
          gameState.turn === gameState.human || gameState.waiting) return;
      gameState.waiting = true;
      renderGame("Computer is thinking…");
      window.clearTimeout(gameState.timer);
      gameState.timer = window.setTimeout(() => {
        if (gameState.finished || gameState.mode !== "computer") return;
        const index = chooseComputerMove();
        gameState.waiting = false;
        if (index >= 0) {
          gameState.board[index] = gameState.human === "X" ? "O" : "X";
          completeTurn("Computer played " + gameState.board[index] + ".");
        } else {
          completeTurn("");
        }
      }, 360);
    }

    function completeTurn(prefix) {
      const result = getWinningLine(gameState.board);
      if (result) {
        gameState.finished = true;
        gameState.winner = result.mark;
        gameState.winningCells = result.cells;
        gameState.scores[result.mark] += 1;
        const winnerLabel = gameState.mode === "computer"
          ? (result.mark === gameState.human ? "You" : "Computer")
          : "Player " + result.mark;
        renderGame(winnerLabel + " win — " + result.mark + " takes the line.");
        return;
      }
      if (gameState.board.every(Boolean)) {
        gameState.finished = true;
        gameState.winner = "draw";
        gameState.scores.draws += 1;
        renderGame("It's a draw. Well played.");
        return;
      }
      gameState.turn = gameState.turn === "X" ? "O" : "X";
      if (gameState.mode === "computer" && gameState.turn !== gameState.human) {
        scheduleComputerMove();
        return;
      }
      const turnLabel = gameState.mode === "computer" ? "Your turn" : "Player " + gameState.turn + "'s turn";
      renderGame(prefix ? prefix + " " + turnLabel + " — " + gameState.turn : turnLabel + " — " + gameState.turn);
    }

    function playCell(index) {
      if (!Number.isInteger(index) || index < 0 || index > 8 ||
          gameState.finished || gameState.waiting || gameState.board[index]) return;
      if (gameState.mode === "computer" && gameState.turn !== gameState.human) return;
      gameState.board[index] = gameState.turn;
      completeTurn("");
    }

    function resetRound() {
      window.clearTimeout(gameState.timer);
      gameState.board = Array(9).fill("");
      gameState.turn = "X";
      gameState.finished = false;
      gameState.waiting = false;
      gameState.winner = "";
      gameState.winningCells = [];
      const firstMessage = gameState.mode === "computer" && gameState.human !== "X"
        ? "Computer starts with X." : gameState.mode === "computer" ? "Your turn — X" : "Player X starts.";
      renderGame(firstMessage);
      if (gameState.mode === "computer" && gameState.human !== "X") scheduleComputerMove();
    }

    function resetScores() {
      gameState.scores = { X: 0, O: 0, draws: 0 };
      resetRound();
      if (gameStatus) gameStatus.textContent = "Scores cleared. New round — X starts.";
    }

    $$("[data-game-mode]", gameRoot).forEach(button => {
      button.addEventListener("click", () => {
        const nextMode = button.dataset.gameMode === "local" ? "local" : "computer";
        if (nextMode === gameState.mode) return;
        gameState.mode = nextMode;
        $$("[data-game-mode]", gameRoot).forEach(item =>
          item.setAttribute("aria-pressed", String(item === button)));
        if (sideControl) sideControl.hidden = nextMode !== "computer";
        resetScores();
        if (gameStatus) gameStatus.textContent = nextMode === "local"
          ? "Two-player mode. Player X starts." : "Computer mode. You play as X.";
      });
    });

    $$("[data-player-mark]", gameRoot).forEach(button => {
      button.addEventListener("click", () => {
        const nextMark = button.dataset.playerMark === "O" ? "O" : "X";
        if (nextMark === gameState.human) return;
        gameState.human = nextMark;
        $$("[data-player-mark]", gameRoot).forEach(item =>
          item.setAttribute("aria-pressed", String(item === button)));
        resetScores();
        if (gameStatus) gameStatus.textContent = nextMark === "O"
          ? "Computer starts with X." : "Your turn — X";
      });
    });

    cells.forEach(cell => cell.addEventListener("click", () => playCell(Number(cell.dataset.gameCell))));
    $('[data-game-action="round"]', gameRoot)?.addEventListener("click", resetRound);
    $('[data-game-action="scores"]', gameRoot)?.addEventListener("click", resetScores);
    renderGame("Your turn — X");
  }

  // Some mobile browsers restore a stale horizontal offset after viewport changes.
  function restoreHorizontalOrigin() {
    if (Math.abs(window.scrollX || 0) > 0.5) {
      window.scrollTo({ left: 0, top: window.scrollY, behavior: "instant" });
    }
  }
  window.addEventListener("pageshow", restoreHorizontalOrigin);
  window.requestAnimationFrame(restoreHorizontalOrigin);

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

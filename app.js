import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const USER = "VoidPhantoms";
const API = "https://api.github.com";
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isSmallDevice = window.matchMedia("(max-width: 760px)").matches || (navigator.deviceMemory && navigator.deviceMemory <= 4);
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

$("#year").textContent = new Date().getFullYear();

let toastTimer;
function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 2200);
}

$("#copy-handle").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText("@VoidPhantoms");
    $("#copy-label").textContent = "Copied @VoidPhantoms";
    toast("Copied @VoidPhantoms");
    setTimeout(() => { $("#copy-label").textContent = "Copy GitHub handle"; }, 1800);
  } catch {
    toast("Copy unavailable. Use github.com/VoidPhantoms");
  }
});

const mobileMenu = $("#mobile-nav");
$("#menu-toggle").addEventListener("click", () => {
  const open = $("#menu-toggle").getAttribute("aria-expanded") !== "true";
  $("#menu-toggle").setAttribute("aria-expanded", String(open));
  $("#menu-toggle").setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  mobileMenu.hidden = !open;
});
$$(".mobile-nav a").forEach(link => link.addEventListener("click", () => {
  mobileMenu.hidden = true;
  $("#menu-toggle").setAttribute("aria-expanded", "false");
  $("#menu-toggle").setAttribute("aria-label", "Open navigation");
}));

async function githubGet(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(API + path, {
      signal: controller.signal,
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }
    });
    if (!response.ok) throw new Error("GitHub API returned " + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString("en-US");
}
function formatDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(date);
}
function relativeDate(value) {
  if (!value) return "Date unavailable";
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  const units = [["year",31536000],["month",2592000],["week",604800],["day",86400],["hour",3600],["minute",60]];
  const found = units.find(item => abs >= item[1]);
  if (!found) return "just now";
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(Math.round(seconds / found[1]), found[0]);
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function setMetric(name, value) {
  const target = $('[data-metric="' + name + '"]');
  if (target) target.textContent = value;
}
function repoLink(repo) {
  return repo.html_url || ("https://github.com/" + USER + "/" + encodeURIComponent(repo.name));
}

function renderActivity(repositories) {
  const list = $("#activity-list");
  const rows = [...repositories].sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)).slice(0, 8);
  if (!rows.length) {
    list.innerHTML = '<div class="activity-empty">No public repository updates were returned by GitHub.</div>';
    return;
  }
  list.innerHTML = rows.map(repo => {
    const summary = (repo.description || "Public repository") + (repo.language ? " · " + repo.language : "");
    return '<div class="activity-row">' +
      '<div class="activity-icon" aria-hidden="true">↗</div>' +
      '<div class="activity-main"><a href="' + escapeHtml(repoLink(repo)) + '" target="_blank" rel="noreferrer">' +
      escapeHtml(repo.name) + '</a><span>' + escapeHtml(summary) + '</span></div>' +
      '<time class="activity-date" datetime="' + escapeHtml(repo.updated_at) + '" title="' + escapeHtml(formatDate(repo.updated_at)) + '">' +
      escapeHtml(relativeDate(repo.updated_at)) + '</time></div>';
  }).join("");
}

function enrichProjectMetadata(repositories) {
  const byName = new Map(repositories.map(repo => [repo.name.toLowerCase(), repo]));
  $$(".live-repo-meta").forEach(meta => {
    const repo = byName.get(meta.dataset.repoMeta.toLowerCase());
    if (!repo) {
      meta.textContent = "Public data unavailable";
      return;
    }
    meta.textContent = formatNumber(repo.stargazers_count) + " stars · " + (repo.language || "Mixed stack");
    meta.title = "Last public repository update: " + formatDate(repo.updated_at);
  });
}

function wireInspect(root = document) {
  $$("[data-inspect]", root).forEach(button => {
    if (button.dataset.wired === "yes") return;
    button.dataset.wired = "yes";
    button.addEventListener("click", () => {
      const id = button.dataset.inspect;
      const panel = $("#detail-" + CSS.escape(id), root);
      if (!panel) return;
      const open = button.getAttribute("aria-expanded") !== "true";
      button.setAttribute("aria-expanded", String(open));
      panel.hidden = !open;
      button.textContent = open ? "Close details" : "Inspect details";
    });
  });
}
wireInspect();

function renderProjectIndex() {
  const index = $("#project-index");
  const featured = $("#featured-projects");
  if (!index || !featured) return;
  index.innerHTML = featured.innerHTML;
  $$(".project-card", index).forEach(card => {
    card.classList.add("index-card");
    const oldInspect = $("[data-inspect]", card);
    const oldDetail = $(".project-detail", card);
    if (oldInspect && oldDetail) {
      const newId = oldInspect.dataset.inspect + "-index";
      oldInspect.dataset.inspect = newId;
      oldDetail.id = "detail-" + newId;
      oldDetail.hidden = true;
      oldInspect.setAttribute("aria-expanded", "false");
      oldInspect.textContent = "Inspect details";
      oldInspect.dataset.wired = "";
    }
  });
  wireInspect(index);
}
renderProjectIndex();

function renderProjectFilters() {
  const buttons = $$(".filter-chip");
  buttons.forEach(button => {
    if (button.dataset.filterWired === "yes") return;
    button.dataset.filterWired = "yes";
    button.addEventListener("click", () => {
    const selected = button.dataset.filter;
    buttons.forEach(item => {
      const active = item === button;
      item.classList.toggle("is-selected", active);
      item.setAttribute("aria-pressed", String(active));
    });
    $$(".project-card", $("#project-index")).forEach(card => {
      card.hidden = selected !== "all" && card.dataset.category !== selected;
    });
    });
  });
}
renderProjectFilters();

function setupTabs() {
  const tabs = $$('[role="tab"]');
  const panels = $$('[role="tabpanel"]');
  function select(tab, moveFocus = false) {
    tabs.forEach(item => {
      const active = item === tab;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-selected", String(active));
      item.tabIndex = active ? 0 : -1;
    });
    panels.forEach(panel => { panel.hidden = panel.id !== tab.getAttribute("aria-controls"); });
    if (moveFocus) tab.focus();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      let next = index;
      if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
      if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = tabs.length - 1;
      select(tabs[next], true);
    });
  });
}
setupTabs();

async function loadPublicCommitSummary() {
  const cacheKey = "vp:public-commit-search:v2-author-date";
  const cacheAge = 15 * 60 * 1000;
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
    if (cached && Number.isFinite(cached.savedAt) && Date.now() - cached.savedAt < cacheAge &&
        Number.isInteger(cached.totalCount) && Array.isArray(cached.items) && !cached.incomplete) {
      return cached;
    }
  } catch { /* Storage can be unavailable in private browsing; fetch normally. */ }

  try {
    const result = await githubGet("/search/commits?q=author%3AVoidPhantoms&sort=author-date&order=desc&per_page=100");
    const summary = {
      totalCount: Number.isInteger(result.total_count) ? result.total_count : null,
      incomplete: result.incomplete_results === true,
      items: (Array.isArray(result.items) ? result.items : []).map(item => ({
        date: item.commit?.author?.date || item.commit?.committer?.date || null,
        repository: item.repository?.full_name || "",
        message: String(item.commit?.message || "").split("\n")[0].slice(0, 160),
        url: typeof item.html_url === "string" && item.html_url.startsWith("https://github.com/")
          ? item.html_url : ""
      }))
    };
    if (summary.incomplete) summary.totalCount = null;
    if (!summary.incomplete && Number.isInteger(summary.totalCount)) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ ...summary, savedAt: Date.now() }));
      } catch { /* A full or disabled storage quota must not break the live page. */ }
    }
    return summary;
  } catch (error) {
    console.warn("Public commit search is temporarily unavailable:", error);
    return null;
  }
}

async function loadGithubData() {
  const status = $("#metrics-status");
  try {
    const results = await Promise.all([
      githubGet("/users/" + USER),
      githubGet("/users/" + USER + "/repos?type=owner&sort=updated&per_page=100"),
      loadPublicCommitSummary()
    ]);
    const profile = results[0];
    const repositories = results[1].filter(repo => !repo.private);
    const commitSummary = results[2];
    const stars = repositories.reduce((sum, repo) => sum + Number(repo.stargazers_count || 0), 0);

    setMetric("repos", formatNumber(profile.public_repos));
    setMetric("stars", formatNumber(stars));
    setMetric("followers", formatNumber(profile.followers));
    setMetric("following", formatNumber(profile.following));

    if (profile.avatar_url) $("#profile-avatar").src = profile.avatar_url;
    $("#profile-avatar").alt = USER + " GitHub avatar";
    status.textContent = "Synced from public GitHub data";
    $("#last-refreshed").textContent = "SYNC / " + new Date().toLocaleTimeString("en", { hour:"2-digit", minute:"2-digit" });

    enrichProjectMetadata(repositories);
    renderActivity(repositories);
    renderProjectIndex();
    renderProjectFilters();
    window.dispatchEvent(new CustomEvent("vp:github-data", { detail: { profile, repositories, commitSummary } }));
  } catch (error) {
    console.warn("Public GitHub data could not be loaded:", error);
    status.textContent = "Live metrics unavailable · try again later";
    ["repos","stars","followers","following"].forEach(name => setMetric(name, "—"));
    $("#last-refreshed").textContent = "SYNC / OFFLINE";
    $$(".live-repo-meta").forEach(node => { node.textContent = "Live data unavailable"; });
    $("#activity-list").innerHTML = '<div class="activity-empty">GitHub data could not be reached. Project links remain available above.</div>';
    window.dispatchEvent(new Event("vp:github-data-error"));
  }
}
loadGithubData();

// Construct a custom procedural sculpture instead of displaying a stock placeholder mesh.
async function init3D() {
  const canvas = $("#void-scene");
  const frame = $(".scene-frame");
  const loading = $("#scene-loading");
  const fallback = $("#scene-fallback");
  const loadingLabel = $("#scene-loading-label");
  const motionButton = $("#motion-toggle");
  if (!canvas || !frame) return;

  let renderer;
  let animationOn = !reducedMotion;
  let inView = true;
  let pointerX = 0;
  let pointerY = 0;
  let targetX = 0;
  let targetY = 0;
  let scene;
  let coreGroup;
  let resizeObserver;
  let rafActive = false;

  function setLoading(message) {
    if (loadingLabel) loadingLabel.textContent = message;
  }
  function revealScene() {
    loading?.classList.add("is-hidden");
    fallback.hidden = true;
  }
  function revealFallback(message) {
    setLoading(message || "3D preview unavailable");
    loading?.classList.add("is-hidden");
    canvas.style.display = "none";
    fallback.hidden = false;
  }

  try {
    if (!window.WebGLRenderingContext) throw new Error("WebGL is not supported in this browser.");
    renderer = new THREE.WebGLRenderer({
      canvas, alpha: true, antialias: !isSmallDevice, powerPreference: "high-performance",
      depth: true, stencil: false
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSmallDevice ? 1.35 : 1.8));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x07101d, 0);

    scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, .1, 80);
    camera.position.set(0, .08, 4.8);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const environment = pmrem.fromScene(room, .035);
    scene.environment = environment.texture;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0xe8dcff, 0x111b34, 1.45));
    const keyLight = new THREE.DirectionalLight(0xffe0bd, 3.2);
    keyLight.position.set(3.5, 4, 4);
    scene.add(keyLight);
    const cyanLight = new THREE.PointLight(0xb894ff, 26, 8, 2);
    cyanLight.position.set(-2.5, 1.3, 1.4);
    scene.add(cyanLight);
    const violetLight = new THREE.PointLight(0xffb778, 20, 8, 2);
    violetLight.position.set(2.3, -1.6, -1.2);
    scene.add(violetLight);

    coreGroup = new THREE.Group();
    scene.add(coreGroup);

    const profile = [
      new THREE.Vector2(0,0), new THREE.Vector2(.18,.025), new THREE.Vector2(.31,.08),
      new THREE.Vector2(.38,.17), new THREE.Vector2(.34,.26), new THREE.Vector2(.25,.37),
      new THREE.Vector2(.21,.52), new THREE.Vector2(.24,.67), new THREE.Vector2(.17,.82),
      new THREE.Vector2(.12,.93), new THREE.Vector2(.075,1.02), new THREE.Vector2(0,1.06)
    ];
    const coreGeometry = new THREE.LatheGeometry(profile, 112);
    coreGeometry.computeVertexNormals();

    const mobileSurface = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#c9aeff"), metalness: .42, roughness: .22,
      clearcoat: 1, clearcoatRoughness: .15, transparent: true, opacity: .82, envMapIntensity: 1.25
    });
    const desktopSurface = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#ffe0bf"), metalness: .12, roughness: .12, transmission: .78,
      thickness: .36, ior: 1.43, attenuationColor: new THREE.Color("#a47ae2"),
      attenuationDistance: 1.75, clearcoat: 1, clearcoatRoughness: .1, envMapIntensity: 1.4
    });
    const shell = new THREE.Mesh(coreGeometry, isSmallDevice ? mobileSurface : desktopSurface);
    shell.position.y = -.53;
    coreGroup.add(shell);

    const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(.235,3), new THREE.MeshPhysicalMaterial({
      color: 0xc2a0ff, metalness: .88, roughness: .17, clearcoat: 1, clearcoatRoughness: .12,
      emissive: 0x34204b, emissiveIntensity: 1.1, envMapIntensity: 1.5
    }));
    coreGroup.add(inner);

    const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(.315,2),
      new THREE.MeshBasicMaterial({ color: 0x91f2ff, wireframe: true, transparent: true, opacity: .24 }));
    wire.position.y = .015;
    coreGroup.add(wire);

    const chrome = new THREE.MeshPhysicalMaterial({ color: 0xc5d4e2, metalness: 1, roughness: .22, clearcoat: .5, envMapIntensity: 1.8 });
    const cyanMetal = new THREE.MeshPhysicalMaterial({
      color: 0xffc17e, metalness: .92, roughness: .2, emissive: 0x492d22, emissiveIntensity: .55, envMapIntensity: 1.5
    });

    function orbitTube(radiusX, radiusY, tiltX, tiltZ, material, width = .009, phase = 0) {
      const points = [];
      for (let i = 0; i <= 180; i++) {
        const t = (i / 180) * Math.PI * 2 + phase;
        const v = new THREE.Vector3(Math.cos(t) * radiusX, Math.sin(t * 2 + phase) * .035, Math.sin(t) * radiusY);
        v.applyAxisAngle(new THREE.Vector3(1,0,0), tiltX);
        v.applyAxisAngle(new THREE.Vector3(0,0,1), tiltZ);
        points.push(v);
      }
      const curve = new THREE.CatmullRomCurve3(points, true, "centripetal");
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, width, 7, true), material);
      coreGroup.add(mesh);
      return mesh;
    }

    const orbitA = orbitTube(.78,.75,.68,-.53,chrome,.012,.1);
    const orbitB = orbitTube(.94,.64,-.83,.58,cyanMetal,.009,.7);
    const orbitC = orbitTube(.64,.97,1.1,.14,chrome,.008,1.3);

    const filamentMaterial = new THREE.LineBasicMaterial({ color: 0xd8c0ff, transparent: true, opacity: .24 });
    for (let strand = 0; strand < 8; strand++) {
      const points = [];
      const phase = strand * (Math.PI * 2 / 8);
      for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        const phi = phase + t * Math.PI * 2.1;
        const y = (t - .5) * 1.9;
        const radius = .44 + .12 * Math.sin(t * Math.PI * 3 + phase);
        points.push(new THREE.Vector3(Math.cos(phi) * radius, y, Math.sin(phi) * radius));
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      coreGroup.add(new THREE.Line(geometry, filamentMaterial));
    }

    [.12,.36,.68,.92].forEach((y,index) => {
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(index === 0 ? .33 : index === 3 ? .14 : .245 - index * .026,.012,8,96),
        index % 2 ? cyanMetal : chrome
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.y = y - .48;
      coreGroup.add(collar);
    });

    const satelliteGeometry = new THREE.OctahedronGeometry(.052,1);
    const satelliteMeshes = [];
    for (let i = 0; i < 7; i++) {
      const material = i % 2
        ? new THREE.MeshPhysicalMaterial({ color: 0x95a8ff, metalness: .9, roughness: .2, emissive: 0x171b57, emissiveIntensity: .55 })
        : new THREE.MeshPhysicalMaterial({ color: 0x83f1ff, metalness: .85, roughness: .18, emissive: 0x073b48, emissiveIntensity: .7 });
      const satellite = new THREE.Mesh(satelliteGeometry, material);
      satellite.userData.phase = (i / 7) * Math.PI * 2;
      satelliteMeshes.push(satellite);
      coreGroup.add(satellite);
    }

    const starCount = isSmallDevice ? 320 : 680;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i*3] = (Math.random() - .5) * 7.5;
      starPositions[i*3+1] = (Math.random() - .5) * 5.5;
      starPositions[i*3+2] = -1.2 - Math.random() * 5.5;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions,3));
    const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({
      color: 0x9bd9ea, size: .012, transparent: true, opacity: .6, sizeAttenuation: true
    }));
    scene.add(stars);

    function resize() {
      const width = Math.max(1, frame.clientWidth);
      const height = Math.max(1, frame.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(frame);
    resize();

    canvas.addEventListener("pointermove", event => {
      const rect = canvas.getBoundingClientRect();
      pointerX = ((event.clientX - rect.left) / rect.width - .5) * 2;
      pointerY = ((event.clientY - rect.top) / rect.height - .5) * 2;
      $("#coord-x").textContent = (pointerX * 18).toFixed(1);
      $("#coord-y").textContent = (pointerY * 18).toFixed(1);
    }, { passive:true });
    canvas.addEventListener("pointerleave", () => { pointerX = 0; pointerY = 0; }, { passive:true });
    canvas.addEventListener("pointermove", () => {
      if (!animationOn && inView && !rafActive) {
        rafActive = true;
        requestAnimationFrame(render);
      }
    }, { passive:true });

    let time = 0;
    const clock = new THREE.Clock();
    const render = () => {
      if (!renderer || !inView || document.hidden) {
        rafActive = false;
        return;
      }
      const delta = Math.min(clock.getDelta(), .04);
      time += delta;
      targetX += (pointerX * .22 - targetX) * .035;
      targetY += (pointerY * .16 - targetY) * .035;

      if (animationOn) {
        coreGroup.rotation.y = time * .13 + targetX;
        coreGroup.rotation.x = Math.sin(time * .22) * .07 + targetY;
        coreGroup.rotation.z = Math.sin(time * .17) * .035;
        inner.rotation.y = -time * .22;
        inner.rotation.x = time * .12;
        wire.rotation.y = time * .09;
        wire.rotation.z = -time * .08;
        orbitA.rotation.y = time * .08;
        orbitB.rotation.x = -.83 + Math.sin(time * .18) * .04;
        orbitC.rotation.z = time * .045;
        satelliteMeshes.forEach((satellite,index) => {
          const phase = time * (.22 + index * .012) + satellite.userData.phase;
          satellite.position.x = Math.cos(phase) * (.84 + (index % 3) * .07);
          satellite.position.z = Math.sin(phase) * (.78 + (index % 2) * .12);
          satellite.position.y = Math.sin(phase * 1.6) * .44;
          satellite.rotation.x = phase;
          satellite.rotation.y = phase * .7;
        });
        stars.rotation.y = time * .008;
      } else {
        coreGroup.rotation.y = targetX;
        coreGroup.rotation.x = targetY;
      }
      renderer.render(scene,camera);
      rafActive = animationOn;
      if (animationOn) requestAnimationFrame(render);
    };

    const observer = new IntersectionObserver(entries => {
      inView = entries[0].isIntersecting;
      if (inView && !rafActive) {
        clock.start();
        requestAnimationFrame(render);
      }
    }, { threshold:.05 });
    observer.observe(frame);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && inView && !rafActive) {
        clock.start();
        requestAnimationFrame(render);
      }
    });

    if (reducedMotion) {
      motionButton.setAttribute("aria-pressed","true");
      motionButton.querySelector("span").textContent = "Motion paused";
    }
    motionButton.addEventListener("click", () => {
      animationOn = !animationOn;
      motionButton.setAttribute("aria-pressed",String(!animationOn));
      motionButton.querySelector("span").textContent = animationOn ? "Motion on" : "Motion paused";
      if (inView && !rafActive) {
        clock.start();
        requestAnimationFrame(render);
      }
    });

    setLoading("Compiling materials");
    await renderer.compileAsync(scene,camera);
    loading?.classList.add("is-hidden");
    fallback.hidden = true;
    if (inView) requestAnimationFrame(render);

    window.addEventListener("pagehide", () => {
      observer.disconnect();
      resizeObserver?.disconnect();
      renderer?.setAnimationLoop(null);
      scene?.traverse(object => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(material => {
            Object.values(material).forEach(value => { if (value && value.isTexture) value.dispose(); });
            material.dispose();
          });
        }
      });
      environment.texture.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
    }, { once:true });
  } catch (error) {
    console.warn("3D scene fallback:",error);
    loading?.classList.add("is-hidden");
    canvas.style.display = "none";
    fallback.hidden = false;
  }
}

init3D();

if (!reducedMotion && "IntersectionObserver" in window) {
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("in-view");
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold:.1 });
  $$(".section-heading,.metrics,.about-section,.closing").forEach(node => {
    node.classList.add("reveal");
    revealObserver.observe(node);
  });
}

const observedSections = ["top","systems","signal","builds","decisions","work","process","about","living-preview","contact"].map(id => document.getElementById(id)).filter(Boolean);
if ("IntersectionObserver" in window) {
  const navObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const activeSection = entry.target.dataset.navSection || entry.target.id;
      $$(".nav-link").forEach(link => link.classList.toggle("active",link.getAttribute("href") === "#" + activeSection));
    });
  }, { rootMargin:"-35% 0px -55% 0px" });
  observedSections.forEach(section => navObserver.observe(section));
}

/* Hidden WhatsApp Easter egg: press and hold the original logo. */
const secretWhatsapp = $("#secret-whatsapp");
if (secretWhatsapp) {
  secretWhatsapp.addEventListener("click", () => {
    window.location.assign("https://wa.me/919569407315?text=Hi%20%40VoidPhantoms");
  });
  $$(".brand-mark").forEach(mark => {
    mark.addEventListener("contextmenu", event => event.preventDefault());
    let holdTimer = 0;
    let activated = false;
    mark.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      activated = false;
      holdTimer = window.setTimeout(() => {
        activated = true;
        secretWhatsapp.click();
      }, 900);
    });
    const cancelHold = () => window.clearTimeout(holdTimer);
    mark.addEventListener("pointerup", cancelHold);
    mark.addEventListener("pointercancel", cancelHold);
    mark.addEventListener("pointerleave", cancelHold);
    mark.closest("a")?.addEventListener("click", event => {
      if (activated) {
        event.preventDefault();
        activated = false;
      }
    });
  });
}

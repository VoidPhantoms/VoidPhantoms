/* VOIDPHANTOMS PRIME — Motion System v2 controller */
(() => {
  "use strict";

  const root = document.documentElement;
  const motionButton = document.getElementById("motion-toggle");
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
  const trackedReveals = new WeakSet();
  const trackedCards = new WeakSet();
  const trackedMagnets = new WeakSet();
  const cleanupCallbacks = [];
  let revealObserver = null;
  let scrollFrame = 0;

  root.classList.add("vp-motion-ready");

  const prefersReducedMotion = () => reducedMotionQuery.matches;
  const isPaused = () => prefersReducedMotion() || motionButton?.getAttribute("aria-pressed") === "true";
  const canUsePointerMotion = () => finePointerQuery.matches && !isPaused();

  function setScrollProgress() {
    scrollFrame = 0;
    const doc = document.documentElement;
    const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
    const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    root.style.setProperty("--vp-scroll-progress", progress.toFixed(4));
  }

  function queueScrollProgress() {
    if (!scrollFrame) scrollFrame = window.requestAnimationFrame(setScrollProgress);
  }

  window.addEventListener("scroll", queueScrollProgress, { passive: true });
  window.addEventListener("resize", queueScrollProgress, { passive: true });
  setScrollProgress();

  function makeVisible(element) {
    element.classList.add("is-visible");
  }

  function observeGroup(elements) {
    const group = Array.from(elements).filter(Boolean);
    group.forEach((element, index) => {
      if (trackedReveals.has(element)) return;
      trackedReveals.add(element);
      element.classList.add("vp-motion-reveal");
      element.style.setProperty("--vp-motion-order", String(Math.min(index, 6)));
      if (isPaused() || !revealObserver) makeVisible(element);
      else revealObserver.observe(element);
    });
  }

  if ("IntersectionObserver" in window && !prefersReducedMotion()) {
    revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        makeVisible(entry.target);
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -52px 0px" });
  }

  function preparePageReveals() {
    const metrics = document.querySelector(".metrics");
    if (metrics) {
      observeGroup([
        metrics.querySelector(".metrics-intro"),
        ...metrics.querySelectorAll(".metric")
      ]);
    }

    const dataSections = document.querySelectorAll(
      ".prime-console, .prime-builds, .prime-games, .prime-signal, " +
      ".prime-decision, .prime-process, .prime-principles"
    );
    dataSections.forEach(section => {
      observeGroup(Array.from(section.children));
    });

    const workSection = document.querySelector(".work-section");
    if (workSection) {
      observeGroup([
        workSection.querySelector(":scope > .section-heading"),
        workSection.querySelector(":scope > .workspace")
      ]);
    }

    const aboutSection = document.querySelector(".about-section");
    if (aboutSection) {
      observeGroup([
        aboutSection.querySelector(":scope > .about-heading"),
        aboutSection.querySelector(":scope > .about-body")
      ]);
    }

    const closing = document.querySelector(".closing");
    if (closing) observeGroup([closing]);
  }

  function syncMotionState() {
    const paused = isPaused();
    root.classList.toggle("vp-motion-paused", paused);
    if (paused) {
      document.querySelectorAll(".vp-motion-reveal").forEach(makeVisible);
      resetPointerMotion();
    }
  }

  function resetCard(card) {
    card.classList.remove("is-pointing");
    card.style.setProperty("--vp-card-tilt-x", "0deg");
    card.style.setProperty("--vp-card-tilt-y", "0deg");
    card.style.setProperty("--vp-card-spot-x", "50%");
    card.style.setProperty("--vp-card-spot-y", "50%");
    const art = card.querySelector(".project-art");
    if (art) {
      art.style.setProperty("--vp-art-core-x", "0px");
      art.style.setProperty("--vp-art-core-y", "0px");
      art.style.setProperty("--vp-art-ring-x", "0px");
      art.style.setProperty("--vp-art-ring-y", "0px");
    }
  }

  const pointerResetters = new Set();
  function resetPointerMotion() {
    pointerResetters.forEach(reset => reset());
  }

  function setupProjectCards() {
    if (!finePointerQuery.matches) return;
    document.querySelectorAll(".project-card").forEach(card => {
      if (trackedCards.has(card)) return;
      trackedCards.add(card);
      let frame = 0;
      let point = null;
      const art = card.querySelector(".project-art");

      const reset = () => {
        point = null;
        if (frame) window.cancelAnimationFrame(frame);
        frame = 0;
        resetCard(card);
      };
      pointerResetters.add(reset);

      card.addEventListener("pointermove", event => {
        if (event.pointerType !== "mouse" || !canUsePointerMotion()) return;
        const rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        point = {
          clientX: event.clientX,
          clientY: event.clientY,
          x: (event.clientX - rect.left) / rect.width - 0.5,
          y: (event.clientY - rect.top) / rect.height - 0.5,
          px: ((event.clientX - rect.left) / rect.width) * 100,
          py: ((event.clientY - rect.top) / rect.height) * 100
        };
        if (frame) return;
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          if (!point || !canUsePointerMotion()) return;
          const { x, y, px, py } = point;
          card.style.setProperty("--vp-card-tilt-x", (x * 3.2).toFixed(2) + "deg");
          card.style.setProperty("--vp-card-tilt-y", (y * -2.7).toFixed(2) + "deg");
          card.style.setProperty("--vp-card-spot-x", px.toFixed(1) + "%");
          card.style.setProperty("--vp-card-spot-y", py.toFixed(1) + "%");
          card.classList.add("is-pointing");
          if (art) {
            const artRect = art.getBoundingClientRect();
            const artX = (point.clientX - artRect.left) / Math.max(1, artRect.width) - 0.5;
            const artY = (point.clientY - artRect.top) / Math.max(1, artRect.height) - 0.5;
            art.style.setProperty("--vp-art-core-x", (artX * -7).toFixed(2) + "px");
            art.style.setProperty("--vp-art-core-y", (artY * -7).toFixed(2) + "px");
            art.style.setProperty("--vp-art-ring-x", (artX * 3).toFixed(2) + "px");
            art.style.setProperty("--vp-art-ring-y", (artY * 3).toFixed(2) + "px");
          }
        });
      }, { passive: true });

      card.addEventListener("pointerleave", reset, { passive: true });
      card.addEventListener("pointercancel", reset, { passive: true });
      cleanupCallbacks.push(() => {
        reset();
        pointerResetters.delete(reset);
      });
    });
  }

  function setupMagneticElements() {
    if (!finePointerQuery.matches) return;
    const magnets = document.querySelectorAll(
      ".hero-actions .button-primary, .hero-actions .button-arcade, " +
      ".about-cta, .closing .button-primary"
    );
    magnets.forEach(element => {
      if (trackedMagnets.has(element)) return;
      trackedMagnets.add(element);
      let frame = 0;
      let point = null;
      const reset = () => {
        point = null;
        if (frame) window.cancelAnimationFrame(frame);
        frame = 0;
        element.style.setProperty("--vp-magnet-x", "0px");
        element.style.setProperty("--vp-magnet-y", "0px");
      };
      pointerResetters.add(reset);
      element.addEventListener("pointermove", event => {
        if (event.pointerType !== "mouse" || !canUsePointerMotion()) return;
        const rect = element.getBoundingClientRect();
        point = {
          x: event.clientX - (rect.left + rect.width / 2),
          y: event.clientY - (rect.top + rect.height / 2)
        };
        if (frame) return;
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          if (!point || !canUsePointerMotion()) return;
          const x = Math.max(-5, Math.min(5, point.x * .12));
          const y = Math.max(-4, Math.min(4, point.y * .12));
          element.style.setProperty("--vp-magnet-x", x.toFixed(2) + "px");
          element.style.setProperty("--vp-magnet-y", y.toFixed(2) + "px");
        });
      }, { passive: true });
      element.addEventListener("pointerleave", reset, { passive: true });
      element.addEventListener("pointercancel", reset, { passive: true });
      cleanupCallbacks.push(() => {
        reset();
        pointerResetters.delete(reset);
      });
    });
  }

  function setupHeroSpotlight() {
    const heroVisual = document.querySelector(".hero-visual");
    if (!heroVisual || !finePointerQuery.matches) return;
    let frame = 0;
    let point = null;
    const reset = () => {
      point = null;
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      heroVisual.classList.remove("is-pointing");
      heroVisual.style.setProperty("--vp-hero-spot-x", "68%");
      heroVisual.style.setProperty("--vp-hero-spot-y", "34%");
    };
    pointerResetters.add(reset);
    heroVisual.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse" || !canUsePointerMotion()) return;
      const rect = heroVisual.getBoundingClientRect();
      point = {
        x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * 100,
        y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * 100
      };
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (!point || !canUsePointerMotion()) return;
        heroVisual.style.setProperty("--vp-hero-spot-x", point.x.toFixed(1) + "%");
        heroVisual.style.setProperty("--vp-hero-spot-y", point.y.toFixed(1) + "%");
        heroVisual.classList.add("is-pointing");
      });
    }, { passive: true });
    heroVisual.addEventListener("pointerleave", reset, { passive: true });
    heroVisual.addEventListener("pointercancel", reset, { passive: true });
    cleanupCallbacks.push(() => {
      reset();
      pointerResetters.delete(reset);
    });
  }

  function animateMetrics() {
    if (isPaused()) return;
    document.querySelectorAll(".metric strong").forEach(metric => {
      metric.classList.remove("vp-metric-ping");
      void metric.offsetWidth;
      metric.classList.add("vp-metric-ping");
    });
  }

  motionButton?.addEventListener("click", () => window.requestAnimationFrame(syncMotionState));
  reducedMotionQuery.addEventListener?.("change", syncMotionState);
  finePointerQuery.addEventListener?.("change", () => {
    if (!finePointerQuery.matches) resetPointerMotion();
    else {
      setupProjectCards();
      setupMagneticElements();
      setupHeroSpotlight();
    }
  });

  preparePageReveals();
  setupProjectCards();
  setupMagneticElements();
  setupHeroSpotlight();
  syncMotionState();

  window.addEventListener("vp:github-data", () => {
    animateMetrics();
    setupProjectCards();
    preparePageReveals();
  });

  window.addEventListener("pagehide", () => {
    revealObserver?.disconnect();
    if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
    cleanupCallbacks.forEach(cleanup => cleanup());
  }, { once: true });
})();
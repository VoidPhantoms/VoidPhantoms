
/* VOIDPHANTOMS PRIME — additive motion controller */
(() => {
  "use strict";
  const root = document.documentElement;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const motionButton = document.getElementById("motion-toggle");

  function syncMotionToggle() {
    const paused = motionButton?.getAttribute("aria-pressed") === "true";
    root.classList.toggle("vp-motion-paused", Boolean(paused));
  }

  motionButton?.addEventListener("click", () => window.requestAnimationFrame(syncMotionToggle));
  syncMotionToggle();
  if (reducedMotion) return;
  root.classList.add("vp-motion-ready");

  const revealTargets = document.querySelectorAll(
    ".work-section > .section-heading, .work-section > .workspace, " +
    ".about-section > .about-heading, .about-section > .about-body, .closing"
  );
  revealTargets.forEach((element) => element.classList.add("vp-motion-reveal"));

  if ("IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -48px 0px" });
    revealTargets.forEach((element) => revealObserver.observe(element));
    window.addEventListener("pagehide", () => revealObserver.disconnect(), { once: true });
  } else {
    revealTargets.forEach((element) => element.classList.add("is-visible"));
  }

  window.addEventListener("vp:github-data", () => {
    document.querySelectorAll(".metric strong").forEach((metric) => {
      metric.classList.remove("vp-metric-ping");
      void metric.offsetWidth;
      metric.classList.add("vp-metric-ping");
      window.setTimeout(() => metric.classList.remove("vp-metric-ping"), 850);
    });
  });

  if (!finePointer) return;
  document.querySelectorAll(".project-card").forEach((card) => {
    const art = card.querySelector(".project-art");
    if (!art) return;
    let frame = 0;
    let point = null;
    const reset = () => {
      point = null;
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      art.style.setProperty("--vp-art-core-x", "0px");
      art.style.setProperty("--vp-art-core-y", "0px");
      art.style.setProperty("--vp-art-ring-x", "0px");
      art.style.setProperty("--vp-art-ring-y", "0px");
    };
    card.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const rect = art.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      point = {
        x: (event.clientX - rect.left) / rect.width - 0.5,
        y: (event.clientY - rect.top) / rect.height - 0.5
      };
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (!point) return;
        art.style.setProperty("--vp-art-core-x", (point.x * -7).toFixed(2) + "px");
        art.style.setProperty("--vp-art-core-y", (point.y * -7).toFixed(2) + "px");
        art.style.setProperty("--vp-art-ring-x", (point.x * 3).toFixed(2) + "px");
        art.style.setProperty("--vp-art-ring-y", (point.y * 3).toFixed(2) + "px");
      });
    }, { passive: true });
    card.addEventListener("pointerleave", reset, { passive: true });
    card.addEventListener("pointercancel", reset, { passive: true });
  });
})();

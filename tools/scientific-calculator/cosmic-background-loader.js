/* Optional shared portfolio background; calculation remains usable if WebGL/CDN is unavailable. */
import("./portfolio-cosmic-bg.js").catch(() => {
  document.documentElement.classList.add("cosmic-unavailable");
});

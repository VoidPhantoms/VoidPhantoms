/* Register the portfolio's own offline arcade fallback. */
(() => {
  "use strict";
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  const currentScript = document.currentScript;
  const scriptUrl = new URL(currentScript ? currentScript.src : "./offline-arcade-register.js", location.href);
  const workerUrl = new URL("./offline-arcade-sw.js", scriptUrl);
  const scope = new URL("./", scriptUrl).pathname;
  navigator.serviceWorker.register(workerUrl.href, { scope })
    .catch((error) => console.warn("VoidPhantoms offline arcade could not be installed:", error));
})();

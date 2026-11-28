/* ============================================================
   ODERO PRODUCTIONS PORTAL — preview.js

   Stands in for sign-in while the portal runs on demo data. The Jolero
   portal loads auth.js here, which checks who is signed in. For now
   everyone is treated as the admin, so the client view shows the
   "Previewing as" switcher and every admin page opens.

   It also starts the demo gallery service (gallery-demo-sw.js at the
   site root). That runs inside the browser and answers the galleries'
   requests the way the real gallery server would, keeping uploaded
   photos and videos in this browser only.

   Going live: swap this file for a real auth.js, and point
   ODERO_GALLERY_API at a real gallery server.
   ============================================================ */

(function () {
  "use strict";

  // Clickjacking guard: GitHub Pages can't send frame headers, so refuse
  // to run inside someone else's frame.
  if (window.top !== window.self) {
    document.documentElement.style.display = "none";
    try { window.top.location = window.self.location; } catch (e) {}
    return;
  }

  // Site root, worked out from where this file was loaded from
  // (…/portal/preview.js → …/)
  var me = document.currentScript && document.currentScript.src;
  var root = me ? new URL("../", me) : new URL("/", location.href);

  window.ODERO_SITE_ROOT = root.href;
  window.ODERO_GALLERY_API = new URL("demo-gallery-api", root).href;
  window.ODERO_GALLERY_SITE = new URL("gallery/", root).href;

  document.documentElement.classList.add("is-authed", "is-admin", "is-demo");

  /* ---------- the demo gallery service ---------- */

  var ready = null;
  function galleryReady() {
    if (ready) return ready;
    ready = new Promise(function (resolve) {
      if (!("serviceWorker" in navigator)) return resolve(false);
      if (navigator.serviceWorker.controller) return resolve(true);
      var done = false;
      function finish(ok) { if (!done) { done = true; resolve(ok); } }
      navigator.serviceWorker.addEventListener("controllerchange", function () { finish(true); });
      navigator.serviceWorker.register(new URL("gallery-demo-sw.js", root).href, { scope: root.pathname })
        .catch(function () { finish(false); });
      setTimeout(function () { finish(!!navigator.serviceWorker.controller); }, 6000);
    });
    return ready;
  }
  // Start it straight away so it's usually ready before anything asks
  galleryReady();

  var profile = { role: "admin", name: "Christopher" };

  window.PortalAuth = {
    configured: function () { return true; },
    getSession: async function () { return { demo: true }; },
    // The gallery requests carry this. It only means "the demo service is
    // running"; there is nothing secret about it.
    getToken: async function () { return (await galleryReady()) ? "demo" : null; },
    getProfile: async function () { return profile; },
    signOut: async function () {},
    setPassword: async function () { throw new Error("There's no sign-in on the demo yet."); },
    guard: async function () {},
    galleryReady: galleryReady
  };
})();

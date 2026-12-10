(function () {
  // Same order as the app (src/i18n/preference.ts): the saved choice, then the browser's languages, then English.
  var supported = /^(fr|ht|en)\b/i;
  var saved = null;
  try { saved = localStorage.getItem("ana.locale"); } catch (_) { /* storage blocked */ }
  if (!saved) saved = (/(?:^|;\s*)ana_locale=([^;]*)/.exec(document.cookie) || [])[1];
  var wanted = [saved].concat(navigator.languages || [navigator.language]).filter(function (x) { return x && supported.test(x); })[0];
  var l = wanted ? supported.exec(wanted)[1].toLowerCase() : "en";
  document.body.setAttribute("data-l", l);
  document.documentElement.lang = l;
  var buttons = document.querySelectorAll("[data-retry]");
  for (var i = 0; i < buttons.length; i++) buttons[i].addEventListener("click", function () { location.reload(); });
  // Connection back: try the page again, but never in a loop (at most once every 10 seconds, and only when the browser really reports being online).
  window.addEventListener("online", function () {
    if (!navigator.onLine) return;
    try {
      var last = Number(sessionStorage.getItem("ana.offline.reload") || 0);
      if (Date.now() - last < 10000) return;
      sessionStorage.setItem("ana.offline.reload", String(Date.now()));
    } catch (_) { /* storage blocked: reload once anyway */ }
    location.reload();
  });
})();

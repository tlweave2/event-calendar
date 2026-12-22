/*
 * Eventful embed helper. Add it after an Eventful iframe that has the
 * data-eventful attribute, and the iframe grows and shrinks to fit the
 * calendar, so visitors never scroll inside a box. Without this script the
 * iframe keeps the height it was given.
 */
(function () {
  if (window.__eventfulEmbed) return;
  window.__eventfulEmbed = true;

  function frames() {
    return Array.prototype.slice.call(document.querySelectorAll("iframe[data-eventful]"));
  }

  function frameFor(source) {
    var list = frames();
    for (var i = 0; i < list.length; i++) {
      if (list[i].contentWindow === source) return list[i];
    }
    return null;
  }

  function sendViewport(frame) {
    if (!frame.contentWindow) return;
    var rect = frame.getBoundingClientRect();
    var view = window.innerHeight || document.documentElement.clientHeight;
    var top = Math.max(0, -rect.top);
    var height = Math.min(view, rect.bottom) - Math.max(0, rect.top);
    if (height <= 0) height = Math.min(view, rect.height);
    frame.contentWindow.postMessage({ type: "eventful:viewport", top: top, height: height }, "*");
  }

  function sendAll() {
    frames().forEach(sendViewport);
  }

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (!data || data.type !== "eventful:height") return;
    var frame = frameFor(event.source);
    if (!frame) return;
    var height = Number(data.height);
    if (!isFinite(height) || height < 100 || height > 50000) return;
    frame.style.height = height + "px";
    frame.setAttribute("height", String(height));
    frame.setAttribute("scrolling", "no");
    sendViewport(frame);
  });

  var queued = false;
  function onScroll() {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(function () {
      queued = false;
      sendAll();
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
})();

// Lazy-load inline X videos on PFH Exclusive articles, using the homepage video embed pattern.
(function () {
  const videos = document.querySelectorAll(".exclusive-body .exclusive-video");
  if (!videos.length) return;
  let requested = false;

  function loadXWidgets() {
    if (requested) return;
    requested = true;
    const container = document.querySelector(".exclusive-body");
    const existing = document.querySelector('script[src="https://platform.twitter.com/widgets.js"]');
    if (existing) {
      if (window.twttr && window.twttr.widgets) window.twttr.widgets.load(container);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://platform.twitter.com/widgets.js";
    script.async = true;
    script.charset = "utf-8";
    script.onload = () => {
      if (window.twttr && window.twttr.widgets) window.twttr.widgets.load(container);
    };
    document.body.appendChild(script);
  }

  if (!("IntersectionObserver" in window)) {
    loadXWidgets();
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      observer.disconnect();
      loadXWidgets();
    }
  }, { rootMargin: "300px 0px" });
  videos.forEach((video) => observer.observe(video));
})();

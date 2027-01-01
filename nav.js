
(function () {
  var nav = document.querySelector(".site-nav");
  if (!nav) return;
  var burger = nav.querySelector(".nav-burger");
  var groups = Array.prototype.slice.call(nav.querySelectorAll(".nav-has-sub"));
  var mq = window.matchMedia("(max-width: 768px)");
  var hoverTimer = null;

  function setOpen(group, open) {
    group.classList.toggle("is-open", open);
    var btn = group.querySelector(".nav-sub-toggle");
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  function closeAll(except) {
    groups.forEach(function (g) { if (g !== except) setOpen(g, false); });
  }
  function setMenu(open) {
    nav.classList.toggle("is-menu-open", open);
    burger.setAttribute("aria-expanded", open ? "true" : "false");
    if (!open) closeAll();
  }

  burger.addEventListener("click", function () {
    setMenu(burger.getAttribute("aria-expanded") !== "true");
  });

  groups.forEach(function (group) {
    var btn = group.querySelector(".nav-sub-toggle");
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      var open = btn.getAttribute("aria-expanded") === "true";
      // A hover may already have opened it; a click on a hover-opened menu keeps it open,
      // a second click closes it.
      if (open && group.dataset.openedBy === "hover" && !mq.matches) {
        group.dataset.openedBy = "click";
        return;
      }
      closeAll(group);
      setOpen(group, !open);
      group.dataset.openedBy = open ? "" : "click";
    });
    group.addEventListener("mouseenter", function () {
      if (mq.matches) return;
      clearTimeout(hoverTimer);
      closeAll(group);
      if (btn.getAttribute("aria-expanded") !== "true") {
        setOpen(group, true);
        group.dataset.openedBy = "hover";
      }
    });
    group.addEventListener("mouseleave", function () {
      if (mq.matches) return;
      hoverTimer = setTimeout(function () {
        if (group.dataset.openedBy === "hover" && !group.contains(document.activeElement)) setOpen(group, false);
      }, 180);
    });
    group.addEventListener("focusin", function () {
      if (mq.matches) return;
      closeAll(group);
      if (btn.getAttribute("aria-expanded") !== "true") {
        setOpen(group, true);
        group.dataset.openedBy = "focus";
      }
    });
    group.addEventListener("focusout", function (ev) {
      if (mq.matches) return;
      if (!group.contains(ev.relatedTarget)) setOpen(group, false);
    });
  });

  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape") return;
    var openGroup = groups.filter(function (g) { return g.classList.contains("is-open"); })[0];
    if (openGroup) {
      setOpen(openGroup, false);
      openGroup.querySelector(".nav-sub-toggle").focus();
      return;
    }
    if (nav.classList.contains("is-menu-open")) {
      setMenu(false);
      burger.focus();
    }
  });

  document.addEventListener("click", function (ev) {
    if (!nav.contains(ev.target) && !(ev.target.closest && ev.target.closest(".site-nav"))) {
      closeAll();
      if (nav.classList.contains("is-menu-open")) setMenu(false);
    }
  });

  nav.addEventListener("click", function (ev) {
    var a = ev.target.closest("a");
    if (a && mq.matches) setMenu(false);
  });

  function onChange() {
    closeAll();
    setMenu(false);
  }
  if (mq.addEventListener) mq.addEventListener("change", onChange);
  else if (mq.addListener) mq.addListener(onChange);
})();

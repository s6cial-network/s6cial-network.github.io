/* S6cial Network tracker: renders data.json and refreshes it every 5 minutes. */
(function () {
  "use strict";
  var REFRESH_MS = 5 * 60 * 1000;
  var data = null;

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else el.setAttribute(k, v);
      });
    }
    (kids || []).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return el;
  }
  function fill(id, nodes) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = "";
    nodes.forEach(function (n) { if (n) el.appendChild(n); });
  }
  function get(obj, path) {
    return path.split(".").reduce(function (o, k) { return o == null ? o : o[k]; }, obj);
  }
  function fmtDate(iso, withTime) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return iso;
    var opts = { month: "short", day: "numeric", year: "numeric" };
    if (withTime) { opts.hour = "numeric"; opts.minute = "2-digit"; opts.timeZoneName = "short"; }
    return d.toLocaleString(undefined, opts);
  }
  function ago(iso) {
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 90) return "just now";
    var m = Math.round(s / 60);
    if (m < 60) return m + " minutes ago";
    var hr = Math.round(m / 60);
    if (hr < 48) return hr + (hr === 1 ? " hour ago" : " hours ago");
    return Math.round(hr / 24) + " days ago";
  }

  function renderUpdated() {
    var el = document.getElementById("updated");
    if (!el || !data) return;
    el.textContent = "";
    el.appendChild(document.createTextNode("Last updated "));
    el.appendChild(h("b", { text: ago(data.generated_at) }));
    el.appendChild(document.createTextNode(" (" + fmtDate(data.generated_at, true) + "). Rebuilt every 30 minutes."));
  }

  function tile(label, value, unit, note) {
    return h("div", { class: "tile" }, [
      h("div", { class: "lbl", text: label }),
      h("div", { class: "val" + (String(value).length > 14 ? " long" : "") }, [value, unit ? h("small", { text: unit }) : null]),
      note ? h("div", { class: "note", text: note }) : null
    ]);
  }

  function renderTiles() {
    var hd = data.headline || {};
    var c = data.community || {};
    var latest = (data.releases || []).filter(function (r) { return r.latest; })[0] || (data.releases || [])[0];
    var tiles = [
      tile("Stage", hd.stage || "", null, hd.stage_note),
      hd.test_pc ? tile(hd.test_pc.label, hd.test_pc.value, "fps", hd.test_pc.note) : null,
      hd.goal ? tile(hd.goal.label, hd.goal.value, null, hd.goal.note) : null,
      c.members != null ? tile("Community", String(c.members), "members", c.online != null ? c.online + " online right now on Fluxer" : null) : null,
      latest ? tile("Latest build", fmtDate(latest.date), null, latest.name) : null
    ];
    fill("tiles", tiles);
  }

  function renderLadder() {
    var steps = data.ladder || [];
    var done = steps.filter(function (s) { return s.state === "done"; }).length;
    var firstOpen = steps.findIndex(function (s) { return s.state !== "done"; });
    fill("ladder", steps.map(function (s, i) {
      var cls = s.state === "done" ? "done" : (i === firstOpen ? "current" : "");
      return h("li", { class: cls }, [
        h("div", { class: "dot", "aria-hidden": "true", text: s.state === "done" ? "✓" : String(i + 1) }),
        h("div", { class: "name", text: s.name }),
        h("div", { class: "note", text: s.note }),
        h("span", { class: "sr", style: "position:absolute;left:-9999px", text: s.state === "done" ? " (done)" : " (not yet)" })
      ]);
    }));
    var ladder = document.getElementById("ladder");
    var prev = ladder.nextElementSibling;
    if (prev && prev.classList.contains("ladder-sum")) prev.remove();
    var sum = h("p", { class: "ladder-sum" }, [
      h("b", { text: done + " of " + steps.length }),
      " ladder steps done. " + (done === steps.length ? "Now the tracks below decide how good it gets." : "")
    ]);
    ladder.parentNode.insertBefore(sum, ladder.nextSibling);

    fill("tracks", (data.tracks || []).map(function (t) {
      var meter = null;
      if (t.meter && t.meter.max) {
        var pct = Math.max(0, Math.min(100, Math.round(100 * t.meter.value / t.meter.max)));
        meter = h("div", { class: "meter" }, [
          h("div", { class: "meter-bar", role: "img", "aria-label": t.meter.value + " of " + t.meter.max + ". " + t.meter.label }, [h("span", { style: "width:" + pct + "%" })]),
          h("div", { class: "meter-lbl" }, [h("span", { text: t.meter.label }), h("b", { text: t.meter.value + " / " + t.meter.max })])
        ]);
      }
      return h("article", { class: "track" }, [
        h("div", { class: "track-top" }, [h("h3", { text: t.name }), h("span", { class: "chip " + (t.state || ""), text: t.state_label || t.state })]),
        h("p", { text: t.note }),
        meter
      ]);
    }));
  }

  function renderRoadmap() {
    fill("roadmap-list", (data.roadmap || []).map(function (r, i) {
      return h("li", { class: "stage" + (i === 0 ? " now" : "") }, [
        h("span", { class: "num", "aria-hidden": "true", text: String(i + 1) }),
        h("div", { class: "when", text: r.when }),
        h("h3", { text: r.title }),
        h("ul", null, (r.points || []).map(function (p) { return h("li", { text: p }); }))
      ]);
    }));
  }

  function renderReleases() {
    var rels = data.releases || [];
    var top = rels.filter(function (r) { return r.latest; })[0] || rels[0];
    var dl = document.getElementById("dl-latest");
    if (dl && top && (top.zip || top.page)) dl.href = top.zip || top.page;
    if (!rels.length) { fill("releases", [h("li", { class: "empty", text: "No builds listed yet." })]); return; }
    fill("releases", rels.map(function (r) {
      return h("li", { class: "rel" + (r.latest ? " latest" : "") }, [
        h("time", { datetime: r.date, text: fmtDate(r.date) }),
        h("div", null, [
          h("h3", null, [r.name, r.latest ? h("span", { class: "badge", text: "Latest" }) : null]),
          h("p", { text: r.summary }),
          (r.zip || r.page) ? h("p", { class: "dl" }, [
            r.zip ? h("a", { class: "btn btn-sm", href: r.zip, rel: "noopener", text: "Download the zip" }) : null,
            r.page ? h("a", { class: "btn btn-sm btn-ghost", href: r.page, rel: "noopener", text: "Release notes" }) : null
          ]) : null
        ])
      ]);
    }));
  }

  function renderTests() {
    var t = data.tests || { by_card: [] };
    var invite = (data.community_links || {}).invite || "https://fluxer.com/invite/vzG9Hsvi";
    fill("test-sum", [
      h("div", { class: "pill" }, [h("b", { text: String(t.performance_reports || 0) }), "performance reports"]),
      h("div", { class: "pill" }, [h("b", { text: String(t.crash_reports || 0) }), "crash reports"]),
      h("div", { class: "pill" }, [h("b", { text: String(t.cards || 0) }), (t.cards === 1 ? "graphics card" : "graphics cards")])
    ]);
    var rows = t.by_card || [];
    var nodes = [];
    if (!t.performance_reports) {
      nodes.push(h("div", { class: "empty" }, [
        h("b", { text: "No performance reports yet. " }),
        "After a session the launcher writes one for you: press Reports, copy it and post it in #performance-reports. ",
        h("a", { href: invite, rel: "noopener", text: "Join the community" }),
        " to take part."
      ]));
    }
    if (rows.length) {
      var head = h("tr", null, ["Graphics card", "Screen", "Build", "Settings", "Real fps", "Frame gen fps", "Reports"].map(function (x) { return h("th", { scope: "col", text: x }); }));
      var body = rows.map(function (r) {
        var crashes = r.crashes ? r.crashes + (r.crashes === 1 ? " crash" : " crashes") + (r.crash_causes && r.crash_causes.length ? " (" + r.crash_causes.map(function (c) { return c.cause; }).join(", ") + ")" : "") : null;
        return h("tr", null, [
          h("th", { scope: "row" }, [r.card]),
          h("td", { "data-label": "Screen", text: (r.screens || []).join(", ") || "not given" }),
          h("td", { "data-label": "Build", text: (r.builds || []).join(", ") || "not given" }),
          h("td", { "data-label": "Settings", text: r.settings || "not given" }),
          h("td", { class: "num", "data-label": "Real fps" }, [r.real_fps ? r.real_fps : h("span", { class: "muted", text: "no fps yet" })]),
          h("td", { class: "num", "data-label": "Frame gen fps" }, [r.fg_fps ? r.fg_fps : h("span", { class: "muted", text: "not given" })]),
          h("td", { "data-label": "Reports" }, [h("div", null, [String(r.reports) + (r.reports === 1 ? " report" : " reports"), r.longest_minutes ? h("div", { class: "muted", text: "longest " + r.longest_minutes + " min" }) : null, crashes ? h("div", { class: "muted", text: crashes }) : null])])
        ]);
      });
      nodes.push(h("table", null, [h("thead", null, [head]), h("tbody", null, body)]));
    }
    fill("test-table", nodes);
  }

  function renderLinks() {
    fill("link-list", (data.links || []).map(function (l, i) {
      var host = l.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
      return h("a", { class: "link-card" + (i === 0 ? " primary" : ""), href: l.url, rel: "noopener" }, [
        h("div", { class: "t", text: l.name }),
        h("div", { class: "d", text: l.note }),
        h("div", { class: "u", text: host })
      ]);
    }));
  }

  function renderText() {
    document.querySelectorAll("[data-text]").forEach(function (el) {
      var v = get(data, el.getAttribute("data-text"));
      if (typeof v === "string" && v) el.textContent = v;
    });
    var invite = (data.community_links || {}).invite;
    if (invite) document.querySelectorAll("[data-invite]").forEach(function (a) { a.href = invite; });
  }

  function render() {
    var steps = [renderText, renderUpdated, renderTiles, renderLadder, renderRoadmap, renderReleases, renderTests, renderLinks];
    steps.forEach(function (fn) { try { fn(); } catch (e) { if (window.console) console.error(fn.name, e); } });
  }

  function load() {
    fetch("data.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) { data = d; render(); })
      .catch(function () {
        var el = document.getElementById("updated");
        if (el && !data) el.textContent = "Couldn't load the live data right now. Try again in a minute.";
      });
  }

  load();
  setInterval(load, REFRESH_MS);
  setInterval(renderUpdated, 60 * 1000);
})();

// The static version of the workplace trainer. The questions,
// answers and explanations are in data.js, which
// tools/build_static.py of workplace-trainer makes. This file picks
// questions, shuffles the choices and grades the answers. It keeps
// the progress in the browser of this device (localStorage).
(function () {
  "use strict";

  var D = window.WRK;
  var STORE = "wrk-web-v1";
  var SESSION = 20;        // questions in one unit practice
  var EXAM = 40;           // questions in one level exam
  var FINAL_EXAM = 100;    // questions in the final exam
  var PASS = 0.9;          // threshold of a level exam
  var app = document.getElementById("app");

  // data.js did not load (network error, or a blocked script).
  if (!D || !D.levels) {
    app.innerHTML = '<div class="card"><p>題庫沒有載入，可能是網路中斷。' +
      "請確認網路連線，再重新整理這一頁。</p></div>";
    return;
  }

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  // --- progress ------------------------------------------------------------

  // True when this browser cannot keep the progress (site data
  // blocked, or the storage is full). Then the progress of this visit
  // stays in the page only, and refresh() must not replace it.
  var pageOnly = false;

  function load() {
    var raw;
    try {
      raw = localStorage.getItem(STORE);
    } catch (e) {
      return null;   // blocked: keep the progress in the page this time
    }
    try {
      if (raw) return JSON.parse(raw);
    } catch (e) { /* damaged copy: start again */ }
    return { items: {}, exams: {} };
  }
  var state;

  // Read the progress again before each change. Another tab of this
  // browser can have saved answers or a passed exam since this tab
  // opened; a save from the old copy would remove them.
  function refresh() {
    if (pageOnly && state) return;
    var fresh = load();
    if (fresh === null) {
      pageOnly = true;
      if (state) return;
    }
    if (!fresh || typeof fresh !== "object") fresh = {};
    fresh.items = fresh.items || {};
    fresh.exams = fresh.exams || {};
    state = fresh;
  }
  refresh();

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
    } catch (e) {
      pageOnly = true;
    }
  }

  function record(item, ok) {
    refresh();
    var s = state.items[item] || { n: 0, ok: 0 };
    s.n += 1;
    if (ok) s.ok += 1;
    s.last = ok;
    s.t = Date.now();
    state.items[item] = s;
    save();
  }

  // --- bank --------------------------------------------------------------

  var unitTitle = {};
  var levelOf = {};
  D.levels.forEach(function (lvl) {
    lvl.units.forEach(function (u) {
      unitTitle[u.id] = u.title;
      levelOf[u.id] = lvl.id;
    });
  });

  // One item (a question, a term or a calculator question) can have
  // many versions.
  function itemsOf(units) {
    var map = {};
    units.forEach(function (u) {
      (D.questions[u] || []).forEach(function (q) {
        (map[q.item] = map[q.item] || []).push(q);
      });
    });
    return map;
  }

  function known(item) {
    var s = state.items[item];
    return !!(s && s.last);
  }

  function unitProgress(unit) {
    var items = Object.keys(itemsOf([unit]));
    var done = items.filter(known).length;
    return { done: done, total: items.length };
  }

  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function sample(list, n) { return shuffle(list).slice(0, n); }

  // Practice: first the items not seen and the items answered wrongly
  // last time, then the items not seen for the longest time. Equal
  // ranks are in a random sequence.
  function practicePick(map, n) {
    var scored = Object.keys(map).map(function (item) {
      var s = state.items[item];
      var rank;
      if (!s) rank = 0;
      else if (!s.last) rank = 1;
      else rank = 2 + Math.min(s.ok, 5) / 10 + (s.t || 0) / 1e14;
      return { item: item, rank: rank + Math.random() * 0.05 };
    });
    scored.sort(function (a, b) { return a.rank - b.rank; });
    return shuffle(scored.slice(0, n).map(function (x) { return x.item; }));
  }

  // Prepare one question for the screen: pick a version, pick three
  // incorrect choices and shuffle the choices.
  function build(map, item) {
    var q = map[item][Math.floor(Math.random() * map[item].length)];
    var out = { item: item, q: q };
    if (q.a !== undefined) {
      out.choices = shuffle([q.a].concat(sample(q.x, 3)));
    }
    return out;
  }

  // --- screens ------------------------------------------------------------

  function esc(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;",
               "'": "&#39;" }[c];
    });
  }

  function linkify(text) {
    return esc(text).replace(/https:\/\/[^\s<]+/g, function (url) {
      return '<a href="' + url + '" target="_blank" rel="noopener">' +
        url + "</a>";
    });
  }

  function rankName() {
    var name = "職場小白";
    D.levels.forEach(function (lvl) {
      if ((state.exams[lvl.id] || 0) >= PASS) name = lvl.rank;
    });
    return name;
  }

  // Light or dark: follow the system until the reader selects one. A
  // click changes to the other theme and keeps it.
  var themeBtn = document.getElementById("theme");
  function currentTheme() {
    var set = document.documentElement.dataset.theme;
    if (set) return set;
    return matchMedia("(prefers-color-scheme: dark)").matches ?
      "dark" : "light";
  }
  function showTheme() {
    themeBtn.textContent = currentTheme() === "dark" ?
      "☀️ 淺色" : "🌙 深色";
  }
  themeBtn.onclick = function () {
    var next = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("wrk-theme", next); } catch (e) {}
    showTheme();
  };
  matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", showTheme);
  showTheme();

  function header() {
    document.getElementById("rank").textContent = "目前：" + rankName();
  }

  function missedItems() {
    var all = {};
    Object.keys(D.questions).forEach(function (u) {
      D.questions[u].forEach(function (q) {
        var s = state.items[q.item];
        if (s && s.last === false) (all[q.item] = all[q.item] || []).push(q);
      });
    });
    return all;
  }

  function home() {
    header();
    var missed = Object.keys(missedItems()).length;
    var html = "<h1>職場小白訓練</h1>" +
      '<div class="card"><p>這套練習題給剛進台灣科技業的新鮮人，適用各種' +
      "職位。內容包含電子郵件、會議、向上管理、跨部門合作、勞動法規與" +
      "現實裡的潛規則、如何辨識畫大餅與 PUA 並保護自己，以及真實的職場" +
      "鬼故事。先讀教材，再練習。每次練習從題庫隨機抽題，沒有做過與答錯" +
      "的題目優先出現。</p>" +
      '<p class="muted">共同基礎是第 0～12 關。之後分為台廠線與外商線，' +
      "兩條線互不影響。最終測驗包含兩條線的題目。</p>" +
      '<div class="row">' +
      (missed ? '<a class="btn primary" href="#/review">錯題複習（' +
        missed + " 題）</a>" : "") +
      '<button class="btn small" id="reset">清除進度</button></div></div>';
    var track = "";
    D.levels.forEach(function (lvl) {
      if (lvl.track !== track) {
        track = lvl.track;
        html += "<h2>" + esc(track) + "</h2>";
      }
      html += levelCard(lvl);
    });
    app.innerHTML = html;
    document.getElementById("reset").onclick = function () {
      if (confirm("確定要清除這台裝置上的全部練習紀錄？")) {
        state = { items: {}, exams: {} };
        save();
        home();
      }
    };
  }

  function levelCard(lvl) {
    var done = 0, total = 0, units = "";
    lvl.units.forEach(function (u) {
      var p = unitProgress(u.id);
      done += p.done; total += p.total;
      var pct = p.total ? Math.round(100 * p.done / p.total) : 0;
      units += '<div class="unit"><div class="unit-name">' +
        '<a href="#/unit/' + u.id + '">' + esc(u.id + " " + u.title) +
        "</a>" + '<div class="bar"><span style="width:' + pct +
        '%"></span></div></div>' +
        '<span class="muted" style="font-size:13px">' + p.done + "/" +
        p.total + "</span>" +
        '<a class="btn small" href="#/practice/' + u.id + '">練習</a></div>';
    });
    var best = state.exams[lvl.id];
    var tag = best === undefined ? "" :
      '<span class="tag' + (best >= PASS ? " done" : "") + '">總驗收 ' +
      Math.round(best * 100) + "%</span>";
    return '<details class="card level"><summary><span>' +
      '<span class="level-title">第 ' + lvl.id + " 關　" + esc(lvl.title) +
      '</span><br><span class="muted" style="font-size:13px">已答對 ' +
      done + "/" + total + " ・達標稱號：" + esc(lvl.rank) + "</span></span>" +
      tag + "</summary>" + units +
      '<div class="row" style="margin-top:10px">' +
      '<a class="btn" href="#/exam/' + lvl.id + '">' +
      (lvl.id === D.final ? "最終測驗" : "總驗收") + "</a></div></details>";
  }

  function unitPage(unit) {
    header();
    var cards = (D.unit_cards[unit] || []).map(function (i) {
      return D.cards[i];
    });
    var stories = cards.map(function (c) {
      return '<div class="story">' + linkify(c.text) +
        (c.source ? '<br><span class="muted">出處：' + linkify(c.source) +
          "</span>" : "") + "</div>";
    }).join("");
    app.innerHTML = '<p><a href="#/">← 回關卡地圖</a></p>' +
      "<h1>" + esc(unit + " " + unitTitle[unit]) + "</h1>" +
      '<div class="card lesson">' + D.lessons[unit] + "</div>" +
      (cards.length ? '<details class="card"><summary>本單元的笑話與鬼故事（' +
        cards.length + " 則）</summary>" + stories + "</details>" : "") +
      '<div class="row"><a class="btn primary" href="#/practice/' + unit +
      '">開始練習</a></div>';
    window.scrollTo(0, 0);
  }

  // --- answers ------------------------------------------------------------

  var run = null;

  function start(kind, title, map, items, back, extra) {
    run = { kind: kind, title: title, map: map, back: back, extra: extra,
            list: items.map(function (i) { return build(map, i); }),
            at: 0, right: 0, missed: [], answered: false };
    show();
  }

  function show() {
    header();
    var cur = run.list[run.at];
    var q = cur.q;
    var body = '<div class="qhead"><span>' + esc(run.title) + "</span><span>" +
      (run.at + 1) + " / " + run.list.length + "</span></div>" +
      '<div class="progress"><span style="width:' +
      Math.round(100 * run.at / run.list.length) + '%"></span></div>' +
      '<div class="card"><div class="question">' + esc(q.text) + "</div>" +
      (q.code ? '<pre class="code">' + esc(q.code) + "</pre>" : "") +
      (q.given ? '<ul class="given">' + q.given.map(function (g) {
        return "<li>" + esc(g) + "</li>"; }).join("") + "</ul>" : "");
    if (cur.choices) {
      body += '<div class="choices">' + cur.choices.map(function (c, i) {
        return '<button class="btn choice" data-i="' + i + '">' +
          '<span class="key">' + (i + 1) + "</span><span>" + esc(c) +
          "</span></button>";
      }).join("") + "</div>";
    } else {
      body += '<form id="numf" class="row"><input class="num" id="num" ' +
        'inputmode="decimal" autocomplete="off" placeholder="輸入數字">' +
        (q.unit ? "<span>" + esc(q.unit) + "</span>" : "") +
        '<button class="btn primary">送出</button></form>';
    }
    body += '<div id="fb"></div></div>' +
      '<div class="row spread"><a href="#/" id="quit">結束練習</a>' +
      '<button class="btn primary" id="next" hidden>下一題（Enter）</button>' +
      "</div>";
    app.innerHTML = body;
    run.answered = false;
    if (cur.choices) {
      app.querySelectorAll(".choice").forEach(function (b) {
        b.onclick = function () { answerChoice(+b.dataset.i); };
      });
    } else {
      var input = document.getElementById("num");
      input.focus();
      document.getElementById("numf").onsubmit = function (e) {
        e.preventDefault();
        answerNumber(input.value);
      };
    }
    document.getElementById("next").onclick = next;
    window.scrollTo(0, 0);
  }

  function answerChoice(i) {
    if (run.answered) return;
    var cur = run.list[run.at];
    var ok = cur.choices[i] === cur.q.a;
    app.querySelectorAll(".choice").forEach(function (b, j) {
      b.disabled = true;
      if (cur.choices[j] === cur.q.a) b.classList.add("right");
      else if (j === i) b.classList.add("wrong");
    });
    finish(ok, cur.q.a);
  }

  function answerNumber(text) {
    if (run.answered) return;
    var cur = run.list[run.at];
    // A phone keyboard in Chinese mode types full-width digits.
    // Some keyboards type the minus sign U+2212 (−).
    var v = parseFloat(String(text).replace(/[０-９．－＋]/g, function (c) {
      return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
    }).replace(/−/g, "-").replace(/[,，%％\s]/g, ""));
    if (isNaN(v)) {
      var fb = document.getElementById("fb");
      fb.className = "feedback bad";
      fb.textContent = "請輸入數字，例如 183.3。";
      return;
    }
    var ok = Math.abs(v - cur.q.num) < Math.pow(10, -cur.q.dec) + 1e-9;
    document.getElementById("num").disabled = true;
    finish(ok, cur.q.shown);
  }

  function finish(ok, answer) {
    var cur = run.list[run.at];
    run.answered = true;
    if (ok) run.right += 1; else run.missed.push(cur);
    record(cur.item, ok);
    var fb = document.getElementById("fb");
    fb.className = "feedback " + (ok ? "good" : "bad");
    fb.innerHTML = "<strong>" + (ok ? "答對了" : "答錯了，正確答案：" +
      esc(answer)) + "</strong>" + linkify(cur.q.why);
    var btn = document.getElementById("next");
    btn.hidden = false;
    btn.focus();
  }

  function next() {
    run.at += 1;
    if (run.at < run.list.length) show(); else summary();
  }

  function summary() {
    header();
    var total = run.list.length;
    var share = total ? run.right / total : 0;
    var note = "";
    if (run.kind === "exam") {
      refresh();
      var before = state.exams[run.extra] || 0;
      if (share > before) { state.exams[run.extra] = share; save(); }
      note = share >= PASS ? "<p>達標。稱號：" +
        esc(D.levels[run.extra].rank) + "</p>" :
        '<p class="muted">答對至少 ' + Math.round(PASS * 100) +
        "% 才達標。先複習答錯的題目，再考一次。</p>";
    }
    var story = "";
    if (run.kind === "practice") {
      var ids = D.unit_cards[run.extra] || [];
      if (ids.length) {
        var c = D.cards[ids[Math.floor(Math.random() * ids.length)]];
        story = '<div class="story">' + linkify(c.text) +
          (c.source ? '<br><span class="muted">出處：' +
            linkify(c.source) + "</span>" : "") + "</div>";
      }
    }
    var missed = run.missed.map(function (m) {
      var ans = m.q.a !== undefined ? m.q.a : m.q.shown;
      return "<li>" + esc(m.q.text.slice(0, 80)) +
        (m.q.text.length > 80 ? "…" : "") + '<br><span class="muted">' +
        "正確答案：" + esc(ans) + "</span></li>";
    }).join("");
    app.innerHTML = '<div class="card"><div class="muted">' +
      esc(run.title) + '</div><div class="score">' + run.right + " / " +
      total + "</div>" + note +
      (missed ? "<h3>答錯的題目</h3><ul class=\"missed\">" + missed +
        "</ul>" : "<p>全部答對。</p>") + "</div>" + story +
      '<div class="row"><button class="btn primary" id="again">再練一次' +
      '</button><a class="btn" href="' + run.back + '">回上一頁</a>' +
      '<a class="btn" href="#/">回關卡地圖</a></div>';
    document.getElementById("again").onclick = function () { route(true); };
    window.scrollTo(0, 0);
  }

  function practice(unit) {
    var map = itemsOf([unit]);
    start("practice", unit + " " + unitTitle[unit], map,
          practicePick(map, SESSION), "#/unit/" + unit, unit);
  }

  function exam(id) {
    var lvl = D.levels[id];
    var map = itemsOf(lvl.exam);
    var n = id === D.final ? FINAL_EXAM : EXAM;
    start("exam", "第 " + id + " 關總驗收：" + lvl.title, map,
          sample(Object.keys(map), n), "#/", id);
  }

  function review() {
    var map = missedItems();
    var items = Object.keys(map);
    if (!items.length) { location.hash = "#/"; return; }
    start("review", "錯題複習", map, sample(items, SESSION), "#/", null);
  }

  // --- routes ------------------------------------------------------------

  function route(force) {
    refresh();
    var parts = (location.hash || "#/").slice(2).split("/");
    var page = parts[0], arg = parts[1];
    // A typed address can name a built-in property ("constructor").
    if (page === "unit" && has(D.lessons, arg)) unitPage(arg);
    else if (page === "practice" && has(D.lessons, arg)) practice(arg);
    else if (page === "exam" && /^\d+$/.test(arg || "") && D.levels[+arg]) {
      exam(+arg);
    }
    else if (page === "review") review();
    else home();
  }

  document.addEventListener("keydown", function (e) {
    if (!run || !document.querySelector(".qhead")) return;
    if (e.target.tagName === "INPUT" && !run.answered) return;
    if (!run.answered && /^[1-4]$/.test(e.key)) {
      var b = app.querySelector('.choice[data-i="' + (+e.key - 1) + '"]');
      if (b) b.click();
    } else if (run.answered && e.key === "Enter") {
      e.preventDefault();
      next();
    }
  });

  window.addEventListener("hashchange", function () { run = null; route(); });
  route();
})();

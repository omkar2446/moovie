(() => {
  "use strict";

  const PLAYLIST_URL = "https://iptv-org.github.io/iptv/countries/in.m3u";
  const PAGE_SIZE = 48;

  const $ = (id) => document.getElementById(id);
  const els = {
    header: $("site-header"),
    progress: $("scroll-progress"),
    menuToggle: $("menu-toggle"),
    nav: $("main-nav"),
    hero: $("hero"),
    tv: $("tv-3d"),
    heroCount: $("hero-channel-count"),
    channelStat: $("channel-stat"),
    categoryStat: $("category-stat"),
    frame: $("video-frame"),
    video: $("video-player"),
    placeholder: $("player-placeholder"),
    buffering: $("video-buffering"),
    error: $("video-error"),
    topTitle: $("top-title"),
    bigPlay: $("big-play"),
    btnPlay: $("btn-play"),
    btnMute: $("btn-mute"),
    volume: $("volume"),
    btnPip: $("btn-pip"),
    btnFs: $("btn-fs"),
    logoWrap: $("selected-logo-wrap"),
    selCategory: $("selected-category"),
    selTitle: $("selected-title"),
    status: $("player-status"),
    sourceLink: $("open-source"),
    sourceLabel: $("source-label"),
    search: $("channel-search"),
    select: $("category-filter"),
    chips: $("chip-row"),
    results: $("results-count"),
    grid: $("channel-grid"),
    loadMore: $("load-more"),
    empty: $("empty-state"),
    reset: $("reset-filters"),
    loadError: $("load-error"),
    retry: $("retry-load"),
  };

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const state = {
    channels: [],
    filtered: [],
    category: "all",
    query: "",
    shown: 0,
    current: null,
    hls: null,
    netRetries: 0,
    mediaRecovered: false,
  };

  /* ------------------------------------------------------------------
     Playlist
  ------------------------------------------------------------------ */
  function parseM3U(text) {
    const lines = text.split(/\r?\n/);
    const out = [];
    let meta = null;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith("#EXTINF")) {
        const attr = (k) => {
          const m = line.match(new RegExp(k + '="([^"]*)"', "i"));
          return m ? m[1].trim() : "";
        };
        const name = line.slice(line.lastIndexOf(",") + 1).trim();
        const group = attr("group-title").split(";")[0].trim();
        meta = {
          id: attr("tvg-id"),
          logo: attr("tvg-logo"),
          category: group && group.toLowerCase() !== "undefined" ? group : "General",
          name: name || attr("tvg-name") || "Unnamed channel",
        };
      } else if (!line.startsWith("#") && meta) {
        out.push({ ...meta, url: line, index: out.length });
        meta = null;
      }
    }
    return out;
  }

  async function loadPlaylist() {
    els.loadError.hidden = true;
    els.empty.hidden = true;
    els.results.textContent = "Loading Indian channels…";
    els.grid.innerHTML = Array.from({ length: 12 }, () => '<div class="skeleton"></div>').join("");
    try {
      const res = await fetch(PLAYLIST_URL, { cache: "no-cache" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const channels = parseM3U(await res.text());
      if (!channels.length) throw new Error("Empty playlist");
      state.channels = channels;
      setupFilters();
      applyFilters();
    } catch (err) {
      console.error(err);
      els.grid.innerHTML = "";
      els.results.textContent = "Couldn’t load channels";
      els.heroCount.textContent = "India playlist unavailable";
      els.loadError.hidden = false;
    }
  }

  function setupFilters() {
    const counts = new Map();
    state.channels.forEach((c) => counts.set(c.category, (counts.get(c.category) || 0) + 1));
    const cats = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

    els.channelStat.textContent = state.channels.length.toLocaleString("en-IN");
    els.categoryStat.textContent = cats.length;
    els.heroCount.textContent = state.channels.length.toLocaleString("en-IN") + " India channels ready to try";

    els.select.innerHTML = '<option value="all">All categories</option>' +
      [...cats].sort((a, b) => a[0].localeCompare(b[0]))
        .map(([c, n]) => `<option value="${escapeAttr(c)}">${escapeHtml(c)} (${n})</option>`).join("");

    const top = cats.slice(0, 6).map(([c]) => c);
    els.chips.innerHTML = [["all", "All"], ...top.map((c) => [c, c])]
      .map(([v, l]) => `<button type="button" class="chip${v === "all" ? " active" : ""}" data-cat="${escapeAttr(v)}">${escapeHtml(l)}</button>`)
      .join("");
  }

  function applyFilters() {
    const q = state.query.trim().toLowerCase();
    state.filtered = state.channels.filter((c) =>
      (state.category === "all" || c.category === state.category) &&
      (!q || c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)));
    state.shown = 0;
    els.grid.innerHTML = "";
    renderMore();

    const n = state.filtered.length;
    els.results.textContent = n === 1 ? "1 channel" : n.toLocaleString("en-IN") + " channels";
    els.empty.hidden = n !== 0;

    els.select.value = state.category;
    els.chips.querySelectorAll(".chip").forEach((chip) =>
      chip.classList.toggle("active", chip.dataset.cat === state.category));
  }

  function renderMore() {
    const slice = state.filtered.slice(state.shown, state.shown + PAGE_SIZE);
    const html = slice.map(cardHTML).join("");
    els.grid.insertAdjacentHTML("beforeend", html);
    state.shown += slice.length;
    els.loadMore.hidden = state.shown >= state.filtered.length;
    if (!els.loadMore.hidden) {
      els.loadMore.textContent = `Show more channels (${state.filtered.length - state.shown} left)`;
    }
  }

  function cardHTML(c) {
    const active = state.current && state.current.index === c.index ? " active" : "";
    const logo = c.logo
      ? `<span class="card-logo"><img src="${escapeAttr(c.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('no-logo');this.replaceWith(document.createTextNode('${escapeAttr(initials(c.name))}'))"></span>`
      : `<span class="card-logo no-logo">${escapeHtml(initials(c.name))}</span>`;
    return `<button type="button" class="channel-card${active}" data-index="${c.index}" aria-label="Watch ${escapeAttr(c.name)}">
      ${logo}
      <span class="card-body">
        <span class="card-name">${escapeHtml(c.name)}</span>
        <span class="card-meta"><span class="card-badge">${escapeHtml(c.category)}</span></span>
      </span>
      <span class="card-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></span>
    </button>`;
  }

  /* ------------------------------------------------------------------
     Playback
  ------------------------------------------------------------------ */
  const isPlayable = (url) => /\.m3u8?(\?|#|$)|m3u8|\.(mp4|webm|ogv)(\?|#|$)/i.test(url);

  function setStatus(text) { els.status.textContent = text; }

  function showError(message) {
    els.buffering.hidden = true;
    els.error.hidden = false;
    els.error.innerHTML = "<strong>This stream can’t play right now</strong><span></span>";
    els.error.querySelector("span").textContent = message;
    setStatus("Unavailable — try another channel.");
  }

  function destroyHls() {
    if (state.hls) { state.hls.destroy(); state.hls = null; }
  }

  function selectChannel(channel) {
    state.current = channel;
    state.netRetries = 0;
    state.mediaRecovered = false;

    els.grid.querySelectorAll(".channel-card.active").forEach((n) => n.classList.remove("active"));
    const card = els.grid.querySelector(`[data-index="${channel.index}"]`);
    if (card) card.classList.add("active");

    els.selTitle.textContent = channel.name;
    els.topTitle.textContent = channel.name;
    els.selCategory.textContent = channel.category.toUpperCase();
    els.sourceLink.href = channel.url;
    els.sourceLabel.textContent = "Stream link";
    els.logoWrap.innerHTML = channel.logo
      ? `<img src="${escapeAttr(channel.logo)}" alt="" referrerpolicy="no-referrer">`
      : `<span class="selected-logo-fallback">${escapeHtml(initials(channel.name))}</span>`;
    const img = els.logoWrap.querySelector("img");
    if (img) img.onerror = () => { els.logoWrap.innerHTML = `<span class="selected-logo-fallback">${escapeHtml(initials(channel.name))}</span>`; };

    // bring the player into view (only if needed)
    const rect = els.frame.getBoundingClientRect();
    if (rect.top < 70 || rect.bottom > window.innerHeight) {
      els.frame.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    }

    play(channel);
  }

  function play(channel) {
    const v = els.video;
    destroyHls();
    v.pause();
    v.removeAttribute("src");
    v.load();
    els.error.hidden = true;

    if (!isPlayable(channel.url)) {
      els.placeholder.hidden = false;
      els.frame.classList.remove("has-stream");
      els.bigPlay.hidden = true;
      setStatus("Official provider link — opens on the broadcaster’s site.");
      window.open(channel.url, "_blank", "noopener,noreferrer");
      return;
    }

    if (location.protocol === "https:" && channel.url.startsWith("http://")) {
      els.placeholder.hidden = true;
      els.frame.classList.add("has-stream");
      showError("This stream uses an insecure (http) link, which browsers block on secure pages. Use the stream link to try it elsewhere.");
      return;
    }

    els.placeholder.hidden = true;
    els.frame.classList.add("has-stream");
    els.buffering.hidden = false;
    setStatus("Connecting…");

    const isHls = /m3u8/i.test(channel.url);
    if (isHls && window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({ enableWorker: true, lowLatencyMode: false, maxBufferLength: 30, backBufferLength: 30 });
      state.hls = hls;
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => startPlayback());
      hls.on(window.Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && state.netRetries < 2) {
          state.netRetries++;
          setStatus("Network hiccup — retrying…");
          hls.startLoad();
        } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && !state.mediaRecovered) {
          state.mediaRecovered = true;
          hls.recoverMediaError();
        } else {
          destroyHls();
          showError("The stream is offline, region-restricted, or blocked by the broadcaster.");
        }
      });
      hls.loadSource(channel.url);
      hls.attachMedia(v);
    } else if (!isHls || v.canPlayType("application/vnd.apple.mpegurl")) {
      v.src = channel.url;
      v.addEventListener("loadedmetadata", startPlayback, { once: true });
      v.load();
    } else {
      showError("Your browser can’t play this stream format.");
    }
  }

  function startPlayback() {
    const p = els.video.play();
    if (p && p.catch) {
      p.catch(() => {
        els.buffering.hidden = true;
        setStatus("Press play to start.");
      });
    }
  }

  function togglePlay() {
    if (!state.current || !els.frame.classList.contains("has-stream")) return;
    if (els.video.paused) startPlayback(); else els.video.pause();
  }

  function syncPlayState() {
    const v = els.video;
    els.frame.classList.toggle("is-playing", !v.paused && !v.ended);
    els.frame.classList.toggle("is-paused", v.paused);
    const showBig = v.paused && els.frame.classList.contains("has-stream") && els.error.hidden && els.buffering.hidden;
    els.bigPlay.hidden = !showBig;
    els.btnPlay.setAttribute("aria-label", v.paused ? "Play" : "Pause");
  }

  ["play", "pause", "ended"].forEach((e) => els.video.addEventListener(e, syncPlayState));
  els.video.addEventListener("waiting", () => { if (els.frame.classList.contains("has-stream") && els.error.hidden) els.buffering.hidden = false; });
  els.video.addEventListener("playing", () => {
    els.buffering.hidden = true;
    els.error.hidden = true;
    setStatus("Live now" + (state.current ? " · " + state.current.category : ""));
    syncPlayState();
  });
  els.video.addEventListener("canplay", () => { els.buffering.hidden = true; });
  els.video.addEventListener("error", () => {
    if (state.current && !state.hls && els.video.getAttribute("src")) {
      showError("The stream is offline, region-restricted, or in an unsupported format.");
    }
  });

  els.video.addEventListener("click", () => { togglePlay(); poke(); });
  els.video.addEventListener("dblclick", () => toggleFullscreen());
  els.bigPlay.addEventListener("click", togglePlay);
  els.btnPlay.addEventListener("click", togglePlay);

  /* Volume */
  function syncVolume() {
    const v = els.video;
    const level = v.muted ? 0 : v.volume;
    els.volume.value = String(level);
    els.volume.style.setProperty("--vol", Math.round(level * 100) + "%");
    els.frame.classList.toggle("is-muted", v.muted || v.volume === 0);
    els.btnMute.setAttribute("aria-label", v.muted ? "Unmute" : "Mute");
  }
  els.video.addEventListener("volumechange", syncVolume);
  els.btnMute.addEventListener("click", () => { els.video.muted = !els.video.muted; });
  els.volume.addEventListener("input", () => {
    const val = parseFloat(els.volume.value);
    els.video.muted = val === 0;
    els.video.volume = val;
  });
  syncVolume();

  /* Picture in picture */
  if (document.pictureInPictureEnabled && els.video.requestPictureInPicture) {
    els.btnPip.addEventListener("click", async () => {
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else await els.video.requestPictureInPicture();
      } catch (_) { /* ignore */ }
    });
  } else {
    els.btnPip.hidden = true;
  }

  /* ------------------------------------------------------------------
     Fullscreen — fullscreens the whole frame so the custom controls stay,
     the video fills the screen, and playback is never interrupted.
  ------------------------------------------------------------------ */
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const isFullscreen = () => fsElement() === els.frame || els.frame.classList.contains("pseudo-fullscreen");

  function applyFsState() {
    const on = isFullscreen();
    els.frame.classList.toggle("is-fullscreen", on);
    els.btnFs.setAttribute("aria-label", on ? "Exit full screen" : "Enter full screen");
    if (!on) els.frame.classList.remove("idle");
    poke();
  }

  async function enterFullscreen() {
    const wasPlaying = !els.video.paused;
    try {
      if (els.frame.requestFullscreen) {
        await els.frame.requestFullscreen({ navigationUI: "hide" });
      } else if (els.frame.webkitRequestFullscreen) {
        els.frame.webkitRequestFullscreen();
      } else if (els.video.webkitEnterFullscreen) {
        els.video.webkitEnterFullscreen(); // iPhone Safari: native player, keeps playing
        return;
      } else {
        throw new Error("no fullscreen api");
      }
    } catch (_) {
      els.frame.classList.add("pseudo-fullscreen");
      document.body.classList.add("no-scroll");
    }
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock("landscape"); } catch (_) { /* not supported */ }
    applyFsState();
    resumeIf(wasPlaying);
  }

  async function exitFullscreen() {
    const wasPlaying = !els.video.paused;
    if (els.frame.classList.contains("pseudo-fullscreen")) {
      els.frame.classList.remove("pseudo-fullscreen");
      document.body.classList.remove("no-scroll");
    } else if (document.exitFullscreen) {
      try { await document.exitFullscreen(); } catch (_) { /* ignore */ }
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) { /* ignore */ }
    applyFsState();
    resumeIf(wasPlaying);
  }

  // Some browsers pause the <video> while the layout switches; put it back.
  function resumeIf(wasPlaying) {
    if (!wasPlaying) return;
    [0, 150, 500].forEach((ms) => setTimeout(() => {
      if (els.video.paused && state.current) els.video.play().catch(() => {});
    }, ms));
  }

  function toggleFullscreen() {
    if (!state.current || !els.frame.classList.contains("has-stream")) return;
    if (isFullscreen()) exitFullscreen(); else enterFullscreen();
  }

  ["fullscreenchange", "webkitfullscreenchange"].forEach((evt) =>
    document.addEventListener(evt, () => {
      const wasPlaying = !els.video.paused;
      applyFsState();
      resumeIf(wasPlaying);
      if (!fsElement()) { try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch (_) { /* ignore */ } }
    }));
  // iOS native fullscreen exit: make sure we're still playing afterwards
  els.video.addEventListener("webkitendfullscreen", () => resumeIf(true));
  els.btnFs.addEventListener("click", toggleFullscreen);

  /* Auto-hiding controls */
  let idleTimer = 0;
  function poke() {
    els.frame.classList.remove("idle");
    els.frame.classList.add("show-ui");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!els.video.paused) {
        els.frame.classList.add("idle");
        els.frame.classList.remove("show-ui");
      }
    }, 2800);
  }
  ["pointermove", "pointerdown", "touchstart", "keydown"].forEach((e) =>
    els.frame.addEventListener(e, poke, { passive: true }));

  /* Keyboard shortcuts */
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    if (e.key === "/" && !typing) { e.preventDefault(); els.search.focus(); return; }
    if (typing) return;
    const interactive = t && (t.tagName === "BUTTON" || t.tagName === "A");
    switch (e.key.toLowerCase()) {
      case "f": toggleFullscreen(); break;
      case "m": els.video.muted = !els.video.muted; break;
      case " ":
      case "k":
        if (e.key === " " && interactive) return;
        e.preventDefault(); togglePlay(); break;
      case "escape":
        if (els.frame.classList.contains("pseudo-fullscreen")) exitFullscreen();
        break;
    }
  });

  /* ------------------------------------------------------------------
     Events: search, filters, cards
  ------------------------------------------------------------------ */
  let searchTimer = 0;
  els.search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.query = els.search.value; applyFilters(); }, 140);
  });
  els.select.addEventListener("change", () => { state.category = els.select.value; applyFilters(); });
  els.chips.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    state.category = chip.dataset.cat;
    applyFilters();
  });
  els.reset.addEventListener("click", () => {
    state.query = ""; state.category = "all"; els.search.value = "";
    applyFilters();
  });
  els.retry.addEventListener("click", loadPlaylist);
  els.loadMore.addEventListener("click", renderMore);

  els.grid.addEventListener("click", (e) => {
    const card = e.target.closest(".channel-card");
    if (!card) return;
    const ch = state.channels[Number(card.dataset.index)];
    if (ch) selectChannel(ch);
  });

  /* 3D tilt on channel cards */
  if (finePointer && !reduceMotion) {
    els.grid.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const card = e.target.closest(".channel-card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      card.classList.add("tilting");
      card.style.setProperty("--ry", ((px - 0.5) * 16).toFixed(2) + "deg");
      card.style.setProperty("--rx", ((0.5 - py) * 14).toFixed(2) + "deg");
      card.style.setProperty("--mx", (px * 100).toFixed(1) + "%");
      card.style.setProperty("--my", (py * 100).toFixed(1) + "%");
    });
    els.grid.addEventListener("pointerout", (e) => {
      const card = e.target.closest(".channel-card");
      if (!card || card.contains(e.relatedTarget)) return;
      card.classList.remove("tilting");
      card.style.setProperty("--rx", "0deg");
      card.style.setProperty("--ry", "0deg");
    });

    /* Hero TV follows the pointer */
    els.hero.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const r = els.hero.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      els.tv.classList.add("is-interacting");
      els.tv.style.setProperty("--ry", (14 + px * 26).toFixed(2) + "deg");
      els.tv.style.setProperty("--rx", (-6 - py * 18).toFixed(2) + "deg");
    });
    els.hero.addEventListener("pointerleave", () => {
      els.tv.classList.remove("is-interacting");
      els.tv.style.setProperty("--ry", "14deg");
      els.tv.style.setProperty("--rx", "-6deg");
    });
  }

  /* ------------------------------------------------------------------
     Page chrome
  ------------------------------------------------------------------ */
  els.menuToggle.addEventListener("click", () => {
    const open = els.nav.classList.toggle("open");
    els.menuToggle.setAttribute("aria-expanded", String(open));
  });
  els.nav.addEventListener("click", (e) => {
    if (e.target.closest("a")) {
      els.nav.classList.remove("open");
      els.menuToggle.setAttribute("aria-expanded", "false");
    }
  });

  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      els.progress.style.transform = `scaleX(${max > 0 ? Math.min(window.scrollY / max, 1) : 0})`;
      els.header.classList.toggle("scrolled", window.scrollY > 8);
      ticking = false;
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  if ("IntersectionObserver" in window) {
    const revealIO = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); revealIO.unobserve(en.target); } });
    }, { threshold: 0.12 });
    document.querySelectorAll(".reveal").forEach((n) => revealIO.observe(n));

    const links = [...document.querySelectorAll(".nav-link")];
    const sections = links.map((l) => document.querySelector(l.getAttribute("href"))).filter(Boolean);
    const navIO = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        links.forEach((l) => l.classList.toggle("active", l.getAttribute("href") === "#" + en.target.id));
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    sections.forEach((s) => navIO.observe(s));
  } else {
    document.querySelectorAll(".reveal").forEach((n) => n.classList.add("in"));
  }

  /* ------------------------------------------------------------------
     Helpers
  ------------------------------------------------------------------ */
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function escapeAttr(s) { return escapeHtml(s); }
  function initials(name) {
    const w = name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
    return ((w[0] || "?")[0] + (w[1] ? w[1][0] : "")).toUpperCase();
  }

  if ("serviceWorker" in navigator) { /* intentionally not registered: streams are never cached */ }

  loadPlaylist();
})();

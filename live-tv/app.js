(() => {
  "use strict";

  const PLAYLIST_URL = "https://iptv-org.github.io/iptv/countries/in.m3u";
  const PAGE_SIZE = 48;
  const LANGUAGE_NAMES = {
    asm: "Assamese",
    ben: "Bengali",
    bho: "Bhojpuri",
    ces: "Czech",
    eng: "English",
    fra: "French",
    gom: "Goan Konkani",
    guj: "Gujarati",
    heb: "Hebrew",
    hin: "Hindi",
    hne: "Chhattisgarhi",
    ind: "Indonesian",
    kan: "Kannada",
    kok: "Konkani",
    lus: "Mizo",
    mal: "Malayalam",
    mar: "Marathi",
    nep: "Nepali",
    ori: "Odia",
    ory: "Odia",
    pan: "Punjabi",
    por: "Portuguese",
    rus: "Russian",
    sat: "Santali",
    sgn: "Sign language",
    spa: "Spanish",
    tam: "Tamil",
    tel: "Telugu",
    und: "Unspecified",
    urd: "Urdu",
    zho: "Chinese",
  };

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
    banner: $("channel-banner"),
    bannerNumber: $("banner-number"),
    bannerLogo: $("banner-logo"),
    bannerName: $("banner-name"),
    bannerProgramme: $("banner-programme"),
    bannerTime: $("banner-time"),
    nowNext: $("now-next-bar"),
    nowProgramme: $("now-programme"),
    nowProgrammeTime: $("now-programme-time"),
    nowProgress: $("now-progress-fill"),
    nextProgramme: $("next-programme"),
    nextProgrammeTime: $("next-programme-time"),
    clock: $("live-clock"),
    date: $("live-date"),
    guideSearch: $("guide-search"),
    guideTabs: $("epg-category-tabs"),
    guideResults: $("epg-results"),
    guideCoverage: $("epg-coverage"),
    guideDate: $("guide-date"),
    guideEarlier: $("guide-earlier"),
    guideLater: $("guide-later"),
    guideError: $("epg-error"),
    guideViewport: $("epg-viewport"),
    guideContent: $("epg-content"),
    guideTimeRow: $("epg-time-row"),
    guideRows: $("epg-rows"),
    favoritesSection: $("favorites-section"),
    favoritesRow: $("favorites-row"),
    recentSection: $("recent-section"),
    recentRow: $("recent-row"),
    programModal: $("program-modal"),
    programModalChannel: $("program-modal-channel"),
    programModalTitle: $("program-modal-title"),
    programModalTime: $("program-modal-time"),
    programModalDescription: $("program-modal-description"),
    reminderButton: $("reminder-button"),
    reminderStatus: $("reminder-status"),
    miniGuide: $("mini-guide"),
    toast: $("app-toast"),
    search: $("channel-search"),
    select: $("category-filter"),
    language: $("language-filter"),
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
    language: "all",
    query: "",
    shown: 0,
    current: null,
    hls: null,
    audioEl: null,
    audioHls: null,
    audioError: false,
    netRetries: 0,
    mediaRecovered: false,
    recoveryTimer: 0,
    bannerTimer: 0,
    miniGuideTimer: 0,
    guideWasPositioned: false,
    epgByChannel: new Map(),
    epgChannels: [],
    epgCoverageEnd: 0,
    guideDates: [],
    guideSelectedDate: "",
    guideWindowStart: 0,
    epgLoaded: false,
    guideStart: 0,
    guideEnd: 0,
    guideFocusedIndex: 0,
    favorites: new Set(readLocalArray("shro-tv-favorites").filter((id) => typeof id === "string")),
    recentIds: readLocalArray("shro-tv-recent").filter((id) => typeof id === "string"),
    reminders: readLocalArray("shro-tv-reminders"),
    reminderTimers: new Map(),
    selectedProgram: null,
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
          languages: attr("tvg-language"),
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

  function makeChannelRecord(channel, index) {
    return {
      id: channel.id || `playlist-${index + 1}`,
      number: index + 1,
      index,
      name: channel.title || channel.name || "Unknown Channel",
      logo: channel.logo || "",
      category: channel.category || "General",
      languages: channel.languages || "",
      format: channel.format || "",
      streamUrl: channel.url || channel.stream || "",
      audioUrl: channel.audioUrl || "",
    };
  }

  function normalizeSearchText(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  }

  function languageCodes(value) {
    return [...new Set(String(value || "")
      .split(",")
      .map((code) => code.trim().toLowerCase())
      .map((code) => code === "ory" ? "ori" : code)
      .filter(Boolean))];
  }

  function languageName(code) {
    return LANGUAGE_NAMES[code] || code.toUpperCase();
  }

  function streamQuality(channel) {
    const match = String(channel.format || "").match(/(\d{3,4})[pi]/i);
    const quality = match ? Number(match[1]) : 0;
    return /\[(?:geo-blocked|not\s+24\/7)\]/i.test(channel.name) ? quality - 10000 : quality;
  }

  function displayChannelName(name) {
    return String(name || "Unknown Channel")
      .replace(/\s+\((?:\d{3,4}[pi]|no logo)\)/gi, "")
      .replace(/\s+\[(?:geo-blocked|not\s+24\/7)\]/gi, "")
      .replace(/\s+(?:HD|SD|FHD|UHD)$/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function deduplicateChannels(channels) {
    const unique = [];
    const byName = new Map();
    channels.forEach((channel) => {
      const name = displayChannelName(channel.name);
      const nameKey = normalizeSearchText(name);
      const index = byName.get(nameKey);
      if (index === undefined) {
        byName.set(nameKey, unique.length);
        unique.push({ ...channel, name, languages: languageCodes(channel.languages).join(", ") });
      } else {
        const existing = unique[index];
        const languages = [...new Set([
          ...languageCodes(existing.languages),
          ...languageCodes(channel.languages),
        ])];
        const preferred = streamQuality(channel) > streamQuality(existing) ? channel : existing;
        unique[index] = { ...preferred, name, languages: languages.join(", ") };
      }
    });

    return unique.map((channel, index) => ({
      ...channel,
      index,
      number: index + 1,
    }));
  }

  async function setChannelCatalog(channels) {
    state.channels = deduplicateChannels(channels);
    setupFilters();
    applyFilters();
    await loadGuideData();
    applyFilters();
    renderRecent();
    renderFavorites();
    if (state.current) {
      updateNowNext();
    } else {
      restoreLastChannel();
    }
  }

  async function loadPlaylist() {
    els.loadError.hidden = true;
    els.empty.hidden = true;
    els.results.textContent = "Loading Indian channels…";
    els.grid.innerHTML = Array.from({ length: 12 }, () => '<div class="skeleton"></div>').join("");
    try {
      const localRes = await fetch("./india-channels.json", { cache: "no-cache" });
      if (!localRes.ok) throw new Error("HTTP " + localRes.status);
      const localData = await localRes.json();
      const rawList = Array.isArray(localData) ? localData : (localData.channels || []);
      const channels = rawList.map(makeChannelRecord).filter((c) => c.streamUrl);
      if (!channels.length) throw new Error("Empty local catalog");
      await setChannelCatalog(channels);
    } catch (err) {
      console.warn("Local India catalog failed, trying remote playlist:", err);
      try {
        const res = await fetch(PLAYLIST_URL, { cache: "no-cache" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const channels = parseM3U(await res.text()).map(makeChannelRecord).filter((c) => c.streamUrl);
        if (!channels.length) throw new Error("Empty playlist");
        await setChannelCatalog(channels);
      } catch (remoteErr) {
        console.error("Could not load either India channel source:", { local: err, remote: remoteErr });
        els.grid.innerHTML = "";
        els.results.textContent = "Couldn’t load channels";
        els.heroCount.textContent = "India playlist unavailable";
        els.loadError.hidden = false;
      }
    }
  }

  function setupFilters() {
    const counts = new Map();
    const languageCounts = new Map();
    state.channels.forEach((c) => counts.set(c.category, (counts.get(c.category) || 0) + 1));
    state.channels.forEach((channel) => {
      languageCodes(channel.languages).forEach((code) =>
        languageCounts.set(code, (languageCounts.get(code) || 0) + 1));
    });
    const cats = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const languages = [...languageCounts.entries()]
      .sort((a, b) => languageName(a[0]).localeCompare(languageName(b[0])));

    els.channelStat.textContent = state.channels.length.toLocaleString("en-IN");
    els.categoryStat.textContent = cats.length;
    els.heroCount.textContent = state.channels.length.toLocaleString("en-IN") + " India channels ready to try";

    els.select.innerHTML = '<option value="all">All categories</option>' +
      [...cats].sort((a, b) => a[0].localeCompare(b[0]))
        .map(([c, n]) => `<option value="${escapeAttr(c)}">${escapeHtml(c)} (${n})</option>`).join("");
    els.language.innerHTML = '<option value="all">All languages</option>' +
      languages.map(([code, count]) =>
        `<option value="${escapeAttr(code)}">${escapeHtml(languageName(code))} (${count})</option>`).join("");

    const top = cats.slice(0, 6).map(([c]) => c);
    els.chips.innerHTML = [["all", "All"], ...top.map((c) => [c, c])]
      .map(([v, l]) => `<button type="button" class="chip${v === "all" ? " active" : ""}" data-cat="${escapeAttr(v)}">${escapeHtml(l)}</button>`)
      .join("");
  }

  function applyFilters() {
    const queryTerms = normalizeSearchText(state.query).split(/\s+/).filter(Boolean);
    state.filtered = state.channels.filter((channel) => {
      if (!matchesCategory(channel, state.category)) return false;
      if (state.language !== "all" && !languageCodes(channel.languages).includes(state.language)) return false;
      if (!queryTerms.length) return true;

      const languages = languageCodes(channel.languages);
      const channelText = normalizeSearchText([
        channel.name,
        channel.id,
        channel.category,
        ...languages,
        ...languages.map(languageName),
      ].join(" "));
      const programmes = state.epgByChannel.get(channel.id) || [];
      const missingTerms = queryTerms.filter((term) => !channelText.includes(term));
      return !missingTerms.length || programmes.some((programme) => {
        const programmeText = normalizeSearchText(
          `${programme.title} ${programme.description} ${programme.category}`);
        return missingTerms.every((term) => programmeText.includes(term));
      });
    });
    state.shown = 0;
    els.grid.innerHTML = "";
    renderMore();

    const n = state.filtered.length;
    els.results.textContent = n === 1 ? "1 channel" : n.toLocaleString("en-IN") + " channels";
    els.empty.hidden = n !== 0;

    els.select.value = [...els.select.options].some((option) => option.value === state.category)
      ? state.category
      : "all";
    els.language.value = [...els.language.options].some((option) => option.value === state.language)
      ? state.language
      : "all";
    els.chips.querySelectorAll(".chip").forEach((chip) =>
      chip.classList.toggle("active", chip.dataset.cat === state.category));
    els.guideTabs.querySelectorAll(".epg-tab").forEach((tab) => {
      const active = tab.dataset.category === state.category;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    renderGuide();
  }

  function matchesCategory(channel, category) {
    if (!category || category === "all") return true;
    if (channel.category === category) return true;
    const value = category.toLowerCase();
    const source = channel.category.toLowerCase();
    return value === "news" ? source.includes("news")
      : value === "movies" ? source.includes("movie") || source.includes("film")
        : value === "sports" ? source.includes("sport")
          : value === "kids" ? source.includes("kid") || source.includes("children")
            : value === "music" ? source.includes("music")
              : value === "entertainment" ? source.includes("entertainment")
                : false;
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
    els.error.innerHTML = "<strong>Channel unavailable — try another</strong><span></span>";
    els.error.querySelector("span").textContent = message;
    setStatus("Unavailable — try another channel.");
  }

  function reportAudioError(message, details = {}) {
    state.audioError = true;
    setStatus("Audio unavailable: " + message);
    console.warn("Audio playback failed:", details);
  }

  function playAudio() {
    if (!state.audioEl || !state.current || !state.current.audioUrl) return;
    state.audioEl.play().catch((error) => {
      if (error.name === "AbortError") return;
      if (error.name === "NotAllowedError") {
        reportAudioError("the browser blocked playback; press Play to allow it.", {
          name: error.name,
        });
        return;
      }
      reportAudioError("the browser rejected playback.", { name: error.name });
    });
  }

  function destroyHls() {
    if (state.hls) { state.hls.destroy(); state.hls = null; }
    if (state.audioHls) { state.audioHls.destroy(); state.audioHls = null; }
    if (state.audioEl) {
      state.audioEl.pause();
      state.audioEl.removeAttribute("src");
      state.audioEl.load();
    }
  }

  function selectChannel(channel, options = {}) {
    state.current = channel;
    state.netRetries = 0;
    state.mediaRecovered = false;
    clearTimeout(state.recoveryTimer);

    els.selTitle.textContent = channel.name;
    els.topTitle.textContent = channel.name;
    els.selCategory.textContent = channel.category.toUpperCase();
    els.logoWrap.innerHTML = channel.logo
      ? `<img src="${escapeAttr(channel.logo)}" alt="" referrerpolicy="no-referrer">`
      : `<span class="selected-logo-fallback">${escapeHtml(initials(channel.name))}</span>`;
    const img = els.logoWrap.querySelector("img");
    if (img) img.onerror = () => { els.logoWrap.innerHTML = `<span class="selected-logo-fallback">${escapeHtml(initials(channel.name))}</span>`; };

    if (!options.restore) {
      state.recentIds = [channel.id, ...state.recentIds.filter((id) => id !== channel.id)].slice(0, 10);
      writeLocalJSON("shro-tv-recent", state.recentIds);
    }
    writeLocalValue("shro-tv-last-channel", channel.id);

    const card = els.grid.querySelector(`[data-index="${channel.index}"]`);
    els.grid.querySelectorAll(".channel-card.active").forEach((n) => n.classList.remove("active"));
    if (card) card.classList.add("active");

    if (options.scroll !== false) {
      const rect = els.frame.getBoundingClientRect();
      if (rect.top < 70 || rect.bottom > window.innerHeight) {
        els.frame.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      }
    }

    play(channel);
    showChannelBanner(channel);
    updateNowNext();
    renderRecent();
    renderGuide();
  }

  const guideTimeZone = "Asia/Kolkata";
  const guideTimeFormatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: guideTimeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const guideDateFormatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: guideTimeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const guideDatePartsFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: guideTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const GUIDE_SLOT_SECONDS = 30 * 60;
  const GUIDE_SLOT_WIDTH = 128;
  const GUIDE_SLOT_COUNT = 16;
  const GUIDE_WINDOW_SECONDS = GUIDE_SLOT_SECONDS * GUIDE_SLOT_COUNT;
  const GUIDE_WINDOW_STEP = GUIDE_WINDOW_SECONDS;

  function normalizeChannelName(name) {
    return String(name || "").toLocaleLowerCase().replace(/[^a-z0-9]/g, "");
  }

  async function loadGuideChannels() {
    const response = await fetch("../tv-guide/guide-data.json.gz", { cache: "no-cache" });
    if (!response.ok) throw new Error(`Guide data request failed (${response.status}).`);
    if (!response.body || typeof DecompressionStream === "undefined") {
      throw new Error("This browser cannot decompress the local guide data.");
    }
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    const data = await new Response(stream).json();
    if (!Array.isArray(data.channels) || !data.channels.length) {
      throw new Error("The local guide data contains no channels.");
    }
    return data.channels;
  }

  async function loadGuideData() {
    els.guideError.hidden = true;
    try {
      state.epgChannels = await loadGuideChannels();
      const channelsByName = new Map();
      state.epgChannels.forEach((channel) => {
        const key = normalizeChannelName(channel.name);
        if (key && !channelsByName.has(key)) channelsByName.set(key, channel);
      });

      state.epgByChannel = new Map();
      state.channels.forEach((channel) => {
        const guideChannel = channelsByName.get(normalizeChannelName(channel.name));
        if (guideChannel) {
          state.epgByChannel.set(channel.id, guideChannel.programmes || []);
          channel.guideId = guideChannel.id;
        }
      });
      state.epgCoverageEnd = state.epgChannels.reduce((latest, channel) =>
        Math.max(latest, ...(channel.programmes || []).map((programme) => programme.stop)), 0);
      state.guideDates = [...new Set(state.epgChannels.flatMap((channel) =>
        (channel.programmes || []).map((programme) => guideDateKey(programme.start))))].sort();
      const today = guideDateKey(Date.now() / 1000);
      state.guideSelectedDate = state.guideDates.includes(today)
        ? today
        : state.guideDates[state.guideDates.length - 1] || "";
      setDefaultGuideWindow();
      state.guideWasPositioned = false;
      els.guideDate.replaceChildren(...state.guideDates.map((date) => {
        const option = document.createElement("option");
        option.value = date;
        option.textContent = formatGuideDate(Date.parse(`${date}T12:00:00+05:30`) / 1000);
        return option;
      }));
      els.guideDate.value = state.guideSelectedDate;
      els.guideDate.disabled = !state.guideDates.length;
      state.epgLoaded = true;
      updateGuideCoverage();
      scheduleStoredReminders();
    } catch (error) {
      state.epgLoaded = false;
      els.guideError.textContent = `TV schedules could not be loaded: ${error.message}`;
      els.guideError.hidden = false;
      els.guideCoverage.textContent = "Programme data unavailable.";
      console.error("Could not load the local TV guide:", error);
    }
  }

  function formatGuideTime(timestamp) {
    return guideTimeFormatter.format(new Date(Number(timestamp) * 1000));
  }

  function formatGuideDate(timestamp) {
    return guideDateFormatter.format(new Date(Number(timestamp) * 1000));
  }

  function secondsOfDay(timestamp) {
    const [hour, minute] = formatGuideTime(timestamp).split(":").map(Number);
    const second = new Date(Number(timestamp) * 1000).getSeconds();
    return hour * 3600 + minute * 60 + second;
  }

  function setDefaultGuideWindow() {
    state.guideWindowStart = Math.min(
      24 * 60 * 60 - GUIDE_WINDOW_SECONDS,
      Math.floor(secondsOfDay(Date.now() / 1000) / GUIDE_WINDOW_STEP) * GUIDE_WINDOW_STEP,
    );
  }

  function guideDateKey(timestamp) {
    const parts = guideDatePartsFormatter.formatToParts(new Date(Number(timestamp) * 1000));
    const values = {};
    parts.forEach((part) => {
      if (part.type !== "literal") values[part.type] = part.value;
    });
    return `${values.year}-${values.month}-${values.day}`;
  }

  function updateGuideCoverage() {
    if (!state.epgLoaded) {
      els.guideCoverage.textContent = els.guideError.hidden
        ? "Loading local programme data…"
        : "Programme data unavailable.";
      return;
    }
    if (!state.epgCoverageEnd) {
      els.guideCoverage.textContent = "No dated listings available.";
      return;
    }
    const endDate = guideDateKey(state.epgCoverageEnd);
    const today = guideDateKey(Date.now() / 1000);
    const selectedDate = state.guideSelectedDate || today;
    els.guideCoverage.textContent = endDate < today
      ? `Showing ${formatGuideDate(Date.parse(`${selectedDate}T12:00:00+05:30`) / 1000)} · latest listings ${formatGuideDate(state.epgCoverageEnd)} · today’s schedule is not available`
      : `Showing ${formatGuideDate(Date.parse(`${selectedDate}T12:00:00+05:30`) / 1000)} · India Standard Time`;
  }

  function getCurrentAndNext(channel, now = Date.now() / 1000) {
    const programmes = state.epgByChannel.get(channel.id) || [];
    const current = programmes.find((programme) => programme.start <= now && now < programme.stop) || null;
    const next = programmes.find((programme) => programme.start > now) || null;
    return { current, next };
  }

  function showChannelBanner(channel) {
    els.bannerNumber.textContent = String(channel.number).padStart(3, "0");
    els.bannerLogo.innerHTML = channel.logo
      ? `<img src="${escapeAttr(channel.logo)}" alt="">`
      : `<span>${escapeHtml(initials(channel.name))}</span>`;
    els.bannerName.textContent = channel.name;
    updateNowNext();
    els.banner.hidden = false;
    els.banner.classList.add("is-visible");
    clearTimeout(state.bannerTimer);
    state.bannerTimer = setTimeout(() => els.banner.classList.remove("is-visible"), 6500);
  }

  function updateNowNext() {
    if (!state.current) {
      els.nowNext.hidden = true;
      return;
    }
    els.nowNext.hidden = false;
    const { current, next } = getCurrentAndNext(state.current);
    if (!current) {
      const message = state.epgLoaded ? "No current programme listing" : "Schedule unavailable";
      els.nowProgramme.textContent = message;
      els.nowProgrammeTime.textContent = "";
      els.nowProgress.style.width = "0%";
      els.bannerProgramme.textContent = message;
      els.bannerTime.textContent = "";
    } else {
      const now = Date.now() / 1000;
      const progress = Math.max(0, Math.min(100, ((now - current.start) / (current.stop - current.start)) * 100));
      const remaining = Math.max(0, current.stop - now);
      const remainingText = remaining >= 3600
        ? `${Math.floor(remaining / 3600)}h ${Math.floor((remaining % 3600) / 60)}m left`
        : `${Math.max(1, Math.ceil(remaining / 60))}m left`;
      els.nowProgramme.textContent = current.title;
      els.nowProgrammeTime.textContent = `${formatGuideTime(current.start)}–${formatGuideTime(current.stop)}`;
      els.nowProgress.style.width = `${progress}%`;
      els.bannerProgramme.textContent = current.title;
      els.bannerTime.textContent = remainingText;
    }

    if (next) {
      els.nextProgramme.textContent = next.title;
      els.nextProgrammeTime.textContent = `${formatGuideTime(next.start)} · ${formatGuideTime(next.start)}–${formatGuideTime(next.stop)}`;
    } else {
      els.nextProgramme.textContent = state.epgLoaded ? "No upcoming listing" : "Schedule unavailable";
      els.nextProgrammeTime.textContent = "";
    }
  }

  function renderGuide() {
    if (!els.guideRows) return;
    const now = Math.floor(Date.now() / 1000);
    const selectedDate = state.guideSelectedDate || guideDateKey(now);
    const dayStart = Date.parse(`${selectedDate}T00:00:00+05:30`) / 1000;
    const start = dayStart + state.guideWindowStart;
    const end = Math.min(dayStart + 24 * 60 * 60, start + GUIDE_WINDOW_SECONDS);
    const isToday = selectedDate === guideDateKey(now);
    const nowTime = isToday ? now : dayStart + secondsOfDay(now);
    const nowVisible = nowTime >= start && nowTime < end;
    const nowOffset = ((nowTime - start) / GUIDE_SLOT_SECONDS) * GUIDE_SLOT_WIDTH;
    state.guideStart = start;
    state.guideEnd = end;
    els.guideContent.style.setProperty("--guide-slot-width", `${GUIDE_SLOT_WIDTH}px`);
    els.guideContent.style.setProperty("--guide-label-width", "248px");
    els.guideContent.style.setProperty("--guide-track-width", `${GUIDE_SLOT_WIDTH * GUIDE_SLOT_COUNT}px`);
    els.guideEarlier.disabled = state.guideWindowStart <= 0;
    els.guideLater.disabled = state.guideWindowStart >= 24 * 60 * 60 - GUIDE_WINDOW_SECONDS;
    els.guideTimeRow.innerHTML = `
      <div class="epg-corner"><strong>CHANNEL</strong><span>${escapeHtml(formatGuideDate(start))} · ${escapeHtml(formatGuideTime(start))}–${escapeHtml(formatGuideTime(end))}</span></div>
      <div class="epg-time-slots">${Array.from({ length: GUIDE_SLOT_COUNT }, (_value, index) => {
        const time = start + GUIDE_SLOT_SECONDS * index;
        return `<div class="epg-time-slot">${escapeHtml(formatGuideTime(time))}</div>`;
      }).join("")}</div>`;
    const channel = state.current;
    els.guideRows.innerHTML = channel
      ? renderGuideRow(channel, now, start, end, nowOffset, nowVisible, isToday)
      : "";
    els.guideResults.textContent = channel
      ? `Showing schedule for ${channel.name}`
      : "Choose a channel to view its schedule.";
    updateGuideCoverage();
    updateNowNext();

    if (!state.guideWasPositioned && els.guideViewport.clientWidth) {
      els.guideViewport.scrollLeft = Math.max(0, 248 + nowOffset - els.guideViewport.clientWidth * 0.3);
      state.guideWasPositioned = true;
    }
  }

  function renderGuideRow(channel, now, start, end, nowOffset, nowVisible, isToday) {
    const programmes = state.epgByChannel.get(channel.id) || [];
    const visible = programmes.filter((programme) =>
      guideDateKey(programme.start) === state.guideSelectedDate &&
      programme.start < end && programme.stop > start);
    const active = state.current && state.current.id === channel.id;
    const logo = channel.logo
      ? `<img src="${escapeAttr(channel.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
      : `<span>${escapeHtml(initials(channel.name))}</span>`;
    const trackContent = visible.map((programme) => {
      const left = Math.max(0, ((Math.max(programme.start, start) - start) / GUIDE_SLOT_SECONDS) * GUIDE_SLOT_WIDTH);
      const right = Math.min(GUIDE_SLOT_WIDTH * GUIDE_SLOT_COUNT, ((Math.min(programme.stop, end) - start) / GUIDE_SLOT_SECONDS) * GUIDE_SLOT_WIDTH);
      const width = Math.max(42, right - left);
      const isNow = isToday && programme.start <= now && now < programme.stop;
      const progress = isNow ? ((now - programme.start) / (programme.stop - programme.start)) * 100 : 0;
      const label = `${programme.title}, ${formatGuideTime(programme.start)} to ${formatGuideTime(programme.stop)}`;
      return `<button type="button" class="epg-program${isNow ? " is-now" : ""}" style="left:${left}px;width:${width}px;--program-progress:${progress}%" data-channel-index="${channel.index}" data-program-start="${programme.start}" aria-label="${escapeAttr(label)}">
        <span class="epg-program-title">${escapeHtml(programme.title)}</span>
        <span class="epg-program-time">${escapeHtml(formatGuideTime(programme.start))}–${escapeHtml(formatGuideTime(programme.stop))}</span>
        ${isNow ? `<span class="epg-program-progress"></span>` : ""}
      </button>`;
    }).join("");
    const emptyTrack = visible.length
      ? ""
      : `<span class="epg-no-listing">${programmes.length ? "No listing for this time" : "No EPG data for this channel"}</span>`;
    return `<div class="epg-row${active ? " is-active" : ""}" data-row-channel-index="${channel.index}">
      <div class="epg-channel-cell">
        <button type="button" class="epg-channel-select" data-channel-index="${channel.index}" aria-label="Watch channel ${channel.number}, ${escapeAttr(channel.name)}">
          <span class="epg-channel-number">${String(channel.number).padStart(3, "0")}</span>
          <span class="epg-channel-logo">${logo}</span>
          <span class="epg-channel-name">${escapeHtml(channel.name)}</span>
        </button>
        <button type="button" class="epg-favorite${state.favorites.has(channel.id) ? " is-favorite" : ""}" data-favorite-index="${channel.index}" aria-label="${state.favorites.has(channel.id) ? "Remove from" : "Add to"} favorites" aria-pressed="${state.favorites.has(channel.id)}">${state.favorites.has(channel.id) ? "★" : "☆"}</button>
      </div>
      <div class="epg-track">${trackContent}${emptyTrack}${nowVisible ? `<span class="epg-now-line" data-label="${isToday ? "NOW" : "TIME"}" style="left:${nowOffset}px" aria-hidden="true"></span>` : ""}</div>
    </div>`;
  }

  function renderRecent() {
    const channels = state.recentIds
      .map((id) => state.channels.find((channel) => channel.id === id))
      .filter(Boolean);
    els.recentSection.hidden = channels.length === 0;
    els.recentRow.innerHTML = channels.map((channel) => `<button type="button" class="recent-channel${state.current && channel.id === state.current.id ? " is-active" : ""}" data-index="${channel.index}">
      <span class="recent-logo">${channel.logo ? `<img src="${escapeAttr(channel.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : escapeHtml(initials(channel.name))}</span>
      <span><strong>${escapeHtml(channel.name)}</strong><small>${escapeHtml(channel.category)}</small></span>
    </button>`).join("");
  }

  function renderFavorites() {
    const channels = state.channels.filter((channel) => state.favorites.has(channel.id));
    els.favoritesSection.hidden = channels.length === 0;
    els.favoritesRow.innerHTML = channels.map((channel) => `<button type="button" class="recent-channel" data-index="${channel.index}">
      <span class="recent-logo">${channel.logo ? `<img src="${escapeAttr(channel.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : escapeHtml(initials(channel.name))}</span>
      <span><strong>${escapeHtml(channel.name)}</strong><small>${escapeHtml(channel.category)}</small></span>
    </button>`).join("");
  }

  function toggleFavorite(channel) {
    if (state.favorites.has(channel.id)) state.favorites.delete(channel.id);
    else state.favorites.add(channel.id);
    writeLocalJSON("shro-tv-favorites", [...state.favorites]);
    renderGuide();
    renderFavorites();
  }

  function restoreLastChannel() {
    const lastId = readLocalValue("shro-tv-last-channel");
    const channel = state.channels.find((item) => item.id === lastId);
    if (channel) selectChannel(channel, { scroll: false, restore: true });
  }

  function openProgramDetails(channel, programme) {
    const now = Date.now() / 1000;
    if (programme.start <= now && now < programme.stop) {
      selectChannel(channel, { scroll: false });
      return;
    }
    state.selectedProgram = { channel, programme };
    els.programModalChannel.textContent = `${String(channel.number).padStart(3, "0")} · ${channel.name}`;
    els.programModalTitle.textContent = programme.title || "Programme";
    els.programModalTime.textContent = `${formatGuideDate(programme.start)} · ${formatGuideTime(programme.start)}–${formatGuideTime(programme.stop)} IST`;
    els.programModalDescription.textContent = programme.description || "No programme description is available.";
    const alreadySet = state.reminders.some((reminder) =>
      reminder.channelId === channel.id && reminder.programStart === programme.start);
    els.reminderButton.disabled = programme.start <= now;
    els.reminderButton.textContent = alreadySet ? "Reminder set" : "Remind me";
    els.reminderStatus.textContent = alreadySet ? "Saved. Keep this page open for the alert." : "";
    els.programModal.hidden = false;
    document.body.classList.add("modal-open");
    els.reminderButton.focus();
  }

  function closeProgramDetails() {
    els.programModal.hidden = true;
    document.body.classList.remove("modal-open");
    state.selectedProgram = null;
  }

  async function setProgramReminder() {
    if (!state.selectedProgram) return;
    const { channel, programme } = state.selectedProgram;
    const key = `${channel.id}:${programme.start}`;
    const existing = state.reminders.findIndex((reminder) =>
      reminder.channelId === channel.id && reminder.programStart === programme.start);
    if (existing >= 0) {
      state.reminders.splice(existing, 1);
      clearTimeout(state.reminderTimers.get(key));
      state.reminderTimers.delete(key);
      els.reminderButton.textContent = "Remind me";
      els.reminderStatus.textContent = "Reminder removed.";
    } else {
      state.reminders.push({
        channelId: channel.id,
        channelName: channel.name,
        programTitle: programme.title,
        programStart: programme.start,
      });
      writeLocalJSON("shro-tv-reminders", state.reminders);
      els.reminderButton.textContent = "Reminder set";
      els.reminderStatus.textContent = "Saved. Keep this page open for the alert.";
      if ("Notification" in window && Notification.permission === "default") {
        try {
          await Notification.requestPermission();
        } catch (error) {
          console.warn("Notification permission was not granted:", error);
        }
      }
      queueReminder(state.reminders[state.reminders.length - 1]);
    }
    writeLocalJSON("shro-tv-reminders", state.reminders);
  }

  function scheduleStoredReminders() {
    state.reminders = state.reminders.filter((reminder) =>
      reminder && typeof reminder.channelId === "string" &&
      Number.isFinite(reminder.programStart) && reminder.programStart * 1000 > Date.now());
    writeLocalJSON("shro-tv-reminders", state.reminders);
    state.reminders.forEach(queueReminder);
  }

  function queueReminder(reminder) {
    const key = `${reminder.channelId}:${reminder.programStart}`;
    if (state.reminderTimers.has(key)) return;
    const remaining = reminder.programStart * 1000 - Date.now();
    if (remaining <= 0) {
      fireReminder(reminder, key);
      return;
    }
    state.reminderTimers.set(key, setTimeout(() => {
      state.reminderTimers.delete(key);
      if (reminder.programStart * 1000 - Date.now() > 0) queueReminder(reminder);
      else fireReminder(reminder, key);
    }, Math.min(remaining, 2147480000)));
  }

  function fireReminder(reminder, key) {
    state.reminders = state.reminders.filter((item) =>
      !(item.channelId === reminder.channelId && item.programStart === reminder.programStart));
    writeLocalJSON("shro-tv-reminders", state.reminders);
    showToast(`${reminder.programTitle} is starting on ${reminder.channelName}.`);
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification(`${reminder.programTitle} is starting`, {
          body: reminder.channelName,
          icon: state.channels.find((channel) => channel.id === reminder.channelId)?.logo || undefined,
        });
      } catch (error) {
        console.warn("The programme reminder notification could not be shown:", error);
      }
    }
    state.reminderTimers.delete(key);
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3600);
  }

  function play(channel) {
    const v = els.video;
    state.audioError = false;
    destroyHls();
    v.pause();
    v.removeAttribute("src");
    v.load();
    els.error.hidden = true;

    if (!isPlayable(channel.streamUrl)) {
      els.placeholder.hidden = false;
      els.frame.classList.remove("has-stream");
      els.bigPlay.hidden = true;
      setStatus("Official provider link — opens on the broadcaster’s site.");
      window.open(channel.streamUrl, "_blank", "noopener,noreferrer");
      return;
    }

    const needsMediaProxy = /^http:\/\//i.test(channel.streamUrl);
    const playbackUrl = needsMediaProxy
      ? `/api/media-proxy?url=${encodeURIComponent(channel.streamUrl)}`
      : channel.streamUrl;

    els.placeholder.hidden = true;
    els.frame.classList.add("has-stream");
    els.buffering.hidden = false;
    setStatus(needsMediaProxy ? "Connecting via media proxy…" : "Connecting…");

    const isHls = /m3u8/i.test(playbackUrl);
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
      hls.loadSource(playbackUrl);
      hls.attachMedia(v);
    } else if (!isHls || v.canPlayType("application/vnd.apple.mpegurl")) {
      v.src = playbackUrl;
      v.addEventListener("loadedmetadata", startPlayback, { once: true });
      v.load();
    } else {
      showError("Your browser can’t play this stream format.");
    }

    if (channel.audioUrl) {
      if (!state.audioEl) {
        state.audioEl = document.createElement("audio");
        state.audioEl.playsInline = true;
        state.audioEl.style.display = "none";
        state.audioEl.addEventListener("error", () => {
          const error = state.audioEl.error;
          if (!error || !state.current || !state.current.audioUrl) return;
          const reasons = {
            2: "network error",
            3: "unsupported audio format",
            4: "unsupported audio source",
          };
          reportAudioError(reasons[error.code] || "media error.", {
            mediaErrorCode: error.code,
          });
        });
        state.audioEl.addEventListener("playing", () => {
          if (!state.audioError || !state.current || !state.current.audioUrl) return;
          state.audioError = false;
          setStatus("Live now · " + state.current.category);
        });
        document.body.appendChild(state.audioEl);
      }
      const a = state.audioEl;
      a.muted = v.muted;
      a.volume = v.volume;
      const audioPlaybackUrl = /^http:\/\//i.test(channel.audioUrl)
        ? `/api/media-proxy?url=${encodeURIComponent(channel.audioUrl)}`
        : channel.audioUrl;
      if (/m3u8/i.test(audioPlaybackUrl) && window.Hls && window.Hls.isSupported()) {
        const audioHls = new window.Hls({ enableWorker: true, lowLatencyMode: false, maxBufferLength: 30, backBufferLength: 30 });
        state.audioHls = audioHls;
        audioHls.on(window.Hls.Events.MANIFEST_PARSED, () => {
          if (!els.video.paused) playAudio();
        });
        audioHls.on(window.Hls.Events.ERROR, (_e, data) => {
          if (!data.fatal) return;
          reportAudioError("HLS failed; check the provider URL, access, and supported format.", {
            type: data.type,
            details: data.details,
            responseCode: data.response && data.response.code,
          });
        });
        audioHls.loadSource(audioPlaybackUrl);
        audioHls.attachMedia(a);
      } else {
        a.src = audioPlaybackUrl;
        a.addEventListener("loadedmetadata", () => {
          if (!els.video.paused) playAudio();
        }, { once: true });
        a.load();
      }
    }
  }

  function startPlayback() {
    const p = els.video.play();
    if (state.audioEl && state.current && state.current.audioUrl) {
      playAudio();
    }
    if (p && p.catch) {
      p.catch(() => {
        els.buffering.hidden = true;
        setStatus("Press play to start.");
      });
    }
  }

  function togglePlay() {
    if (!state.current || !els.frame.classList.contains("has-stream")) return;
    if (els.video.paused) startPlayback();
    else {
      els.video.pause();
      if (state.audioEl) state.audioEl.pause();
    }
  }

  function syncPlayState() {
    const v = els.video;
    els.frame.classList.toggle("is-playing", !v.paused && !v.ended);
    els.frame.classList.toggle("is-paused", v.paused);
    const showBig = v.paused && els.frame.classList.contains("has-stream") && els.error.hidden && els.buffering.hidden;
    els.bigPlay.hidden = !showBig;
    els.btnPlay.setAttribute("aria-label", v.paused ? "Play" : "Pause");
  }

  ["play", "pause", "ended"].forEach((e) => els.video.addEventListener(e, () => {
    if (state.audioEl && state.current && state.current.audioUrl) {
      if (e === "play") playAudio();
      else state.audioEl.pause();
    }
    syncPlayState();
  }));
  els.video.addEventListener("volumechange", () => {
    if (state.audioEl) {
      state.audioEl.muted = els.video.muted;
      state.audioEl.volume = els.video.volume;
    }
  });
  els.video.addEventListener("waiting", () => { if (els.frame.classList.contains("has-stream") && els.error.hidden) els.buffering.hidden = false; });
  els.video.addEventListener("playing", () => {
    els.buffering.hidden = true;
    els.error.hidden = true;
    if (!state.audioError) {
      setStatus("Live now" + (state.current ? " · " + state.current.category : ""));
    }
    if (state.audioEl && state.current && state.current.audioUrl && state.audioEl.paused) {
      playAudio();
    }
    syncPlayState();
  });
  els.video.addEventListener("canplay", () => { els.buffering.hidden = true; });
  els.video.addEventListener("error", () => {
    if (state.current && !state.hls && els.video.getAttribute("src")) {
      if (state.netRetries < 2) {
        state.netRetries++;
        els.buffering.hidden = false;
        setStatus(`Stream error — retrying (${state.netRetries}/2)…`);
        clearTimeout(state.recoveryTimer);
        state.recoveryTimer = setTimeout(() => {
          if (state.current) play(state.current);
        }, 1400);
      } else {
        showError("The stream is offline, region-restricted, or in an unsupported format.");
      }
    }
  });

  els.video.addEventListener("click", () => { togglePlay(); poke(); });
  els.video.addEventListener("dblclick", () => toggleFullscreen());
  els.bigPlay.addEventListener("click", togglePlay);
  els.btnPlay.addEventListener("click", togglePlay);

  /* Volume */
  const savedVolume = readLocalJSON("shro-tv-volume", null);
  if (savedVolume && Number.isFinite(savedVolume.value)) {
    els.video.volume = Math.max(0, Math.min(1, savedVolume.value));
    els.video.muted = Boolean(savedVolume.muted);
  }

  function syncVolume() {
    const v = els.video;
    const level = v.muted ? 0 : v.volume;
    els.volume.value = String(level);
    els.volume.style.setProperty("--vol", Math.round(level * 100) + "%");
    els.frame.classList.toggle("is-muted", v.muted || v.volume === 0);
    els.btnMute.setAttribute("aria-label", v.muted ? "Unmute" : "Mute");
    writeLocalJSON("shro-tv-volume", { value: v.volume, muted: v.muted });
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

  function changeChannel(delta) {
    if (!state.channels.length) return;
    const currentIndex = state.current ? state.current.index : 0;
    const nextIndex = (currentIndex + delta + state.channels.length) % state.channels.length;
    selectChannel(state.channels[nextIndex], { scroll: false });
  }

  function guideRowButtons(row, selector) {
    return [...row.querySelectorAll(selector)].filter((button) => button.getClientRects().length > 0);
  }

  function moveGuideFocus(direction) {
    const active = document.activeElement;
    const currentRow = active.closest && active.closest(".epg-row");
    if (!currentRow) return false;
    const rows = [...els.guideRows.querySelectorAll(".epg-row")];
    const rowIndex = rows.indexOf(currentRow);
    if (direction === "up" || direction === "down") {
      const target = rows[rowIndex + (direction === "up" ? -1 : 1)];
      if (!target) return rows.length > 1;
      const isProgram = active.classList.contains("epg-program");
      const sourceButtons = guideRowButtons(currentRow, ".epg-program");
      const targetButtons = guideRowButtons(target, ".epg-program");
      if (isProgram && targetButtons.length) {
        const sourceIndex = sourceButtons.indexOf(active);
        targetButtons[Math.min(Math.max(sourceIndex, 0), targetButtons.length - 1)].focus();
      } else {
        target.querySelector(".epg-channel-select").focus();
      }
      return true;
    }

    if (direction === "left" || direction === "right") {
      const buttons = guideRowButtons(currentRow, ".epg-program");
      const index = buttons.indexOf(active);
      if (index < 0) return true;
      const target = buttons[index + (direction === "left" ? -1 : 1)];
      if (target) target.focus();
      return true;
    }
    return false;
  }

  function showMiniGuide() {
    if (!state.current) return;
    const { current, next } = getCurrentAndNext(state.current);
    els.miniGuide.innerHTML = `<span class="mini-guide-channel">${String(state.current.number).padStart(3, "0")} · ${escapeHtml(state.current.name)}</span>
      <strong>${escapeHtml(current ? current.title : "No current programme listing")}</strong>
      <span>${next ? `NEXT · ${escapeHtml(formatGuideTime(next.start))} ${escapeHtml(next.title)}` : "Schedule information unavailable"}</span>`;
    els.miniGuide.hidden = false;
    clearTimeout(state.miniGuideTimer);
    state.miniGuideTimer = setTimeout(() => { els.miniGuide.hidden = true; }, 4800);
  }

  let numberEntry = "";
  let numberEntryTimer = 0;
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target;
    const typing = target && (
      target.tagName === "INPUT" || target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" || target.isContentEditable
    );
    if (e.key === "/" && !typing) {
      e.preventDefault();
      els.guideSearch.focus();
      return;
    }
    if (typing) return;

    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      numberEntry = (numberEntry + e.key).slice(-3);
      showToast(`Channel ${numberEntry}`);
      clearTimeout(numberEntryTimer);
      numberEntryTimer = setTimeout(() => {
        const channel = state.channels.find((item) => item.number === Number(numberEntry));
        if (channel) selectChannel(channel, { scroll: false });
        else showToast(`Channel ${numberEntry} not found.`);
        numberEntry = "";
      }, 900);
      return;
    }

    if (isFullscreen() && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      changeChannel(e.key === "ArrowUp" ? -1 : 1);
      showMiniGuide();
      return;
    }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      const direction = {
        ArrowUp: "up",
        ArrowDown: "down",
        ArrowLeft: "left",
        ArrowRight: "right",
      }[e.key];
      if (moveGuideFocus(direction)) {
        e.preventDefault();
        return;
      }
      if (direction === "up" || direction === "down") {
        e.preventDefault();
        changeChannel(direction === "up" ? -1 : 1);
      }
      return;
    }

    switch (e.key.toLowerCase()) {
      case "f":
        toggleFullscreen();
        break;
      case "m":
        els.video.muted = !els.video.muted;
        break;
      case "g":
        document.body.classList.toggle("guide-hidden");
        if (!document.body.classList.contains("guide-hidden")) {
          document.getElementById("guide").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
        }
        break;
      case " ":
      case "k":
        if (e.key === " " && target && (target.tagName === "BUTTON" || target.tagName === "A")) return;
        e.preventDefault();
        togglePlay();
        break;
      case "escape":
        if (!els.programModal.hidden) closeProgramDetails();
        else if (!els.miniGuide.hidden) els.miniGuide.hidden = true;
        else if (els.frame.classList.contains("pseudo-fullscreen")) exitFullscreen();
        break;
    }
  });

  /* ------------------------------------------------------------------
     Events: search, filters, cards
  ------------------------------------------------------------------ */
  let searchTimer = 0;
  function updateSearch(value) {
    clearTimeout(searchTimer);
    els.search.value = value;
    els.guideSearch.value = value;
    searchTimer = setTimeout(() => { state.query = value; applyFilters(); }, 140);
  }
  els.search.addEventListener("input", () => updateSearch(els.search.value));
  els.guideSearch.addEventListener("input", () => updateSearch(els.guideSearch.value));
  els.select.addEventListener("change", () => { state.category = els.select.value; applyFilters(); });
  els.language.addEventListener("change", () => { state.language = els.language.value; applyFilters(); });
  els.chips.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    state.category = chip.dataset.cat;
    applyFilters();
  });
  els.guideTabs.addEventListener("click", (e) => {
    const tab = e.target.closest(".epg-tab");
    if (!tab) return;
    state.category = tab.dataset.category;
    applyFilters();
  });
  els.guideDate.addEventListener("change", () => {
    state.guideSelectedDate = els.guideDate.value;
    setDefaultGuideWindow();
    state.guideWasPositioned = false;
    renderGuide();
  });
  els.guideEarlier.addEventListener("click", () => {
    state.guideWindowStart = Math.max(0, state.guideWindowStart - GUIDE_WINDOW_STEP);
    state.guideWasPositioned = false;
    renderGuide();
  });
  els.guideLater.addEventListener("click", () => {
    state.guideWindowStart = Math.min(24 * 60 * 60 - GUIDE_WINDOW_SECONDS, state.guideWindowStart + GUIDE_WINDOW_STEP);
    state.guideWasPositioned = false;
    renderGuide();
  });
  els.reset.addEventListener("click", () => {
    state.query = ""; state.category = "all"; state.language = "all";
    els.search.value = ""; els.guideSearch.value = ""; els.language.value = "all";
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

  els.guideRows.addEventListener("click", (e) => {
    const favorite = e.target.closest(".epg-favorite");
    if (favorite) {
      const channel = state.channels[Number(favorite.dataset.favoriteIndex)];
      if (channel) toggleFavorite(channel);
      return;
    }

    const channelButton = e.target.closest(".epg-channel-select");
    if (channelButton) {
      const channel = state.channels[Number(channelButton.dataset.channelIndex)];
      if (channel) selectChannel(channel, { scroll: false });
      return;
    }

    const programButton = e.target.closest(".epg-program");
    if (!programButton) return;
    const channel = state.channels[Number(programButton.dataset.channelIndex)];
    const start = Number(programButton.dataset.programStart);
    const programme = (channel && state.epgByChannel.get(channel.id) || [])
      .find((item) => item.start === start);
    if (channel && programme) openProgramDetails(channel, programme);
  });

  function handleChannelRowClick(event) {
    const button = event.target.closest(".recent-channel");
    if (!button) return;
    const channel = state.channels[Number(button.dataset.index)];
    if (channel) selectChannel(channel, { scroll: false });
  }
  els.recentRow.addEventListener("click", handleChannelRowClick);
  els.favoritesRow.addEventListener("click", handleChannelRowClick);
  els.programModal.addEventListener("click", (e) => {
    if (e.target.closest("[data-close-program]")) closeProgramDetails();
  });
  els.reminderButton.addEventListener("click", setProgramReminder);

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
    const sections = links
      .filter((link) => link.getAttribute("href").startsWith("#"))
      .map((link) => document.querySelector(link.getAttribute("href")))
      .filter(Boolean);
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

  let storageWarningShown = false;
  function reportStorageError(error) {
    if (storageWarningShown) return;
    storageWarningShown = true;
    console.warn("Local TV preferences could not be saved or restored:", error);
  }
  function readLocalJSON(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch (error) {
      reportStorageError(error);
      return fallback;
    }
  }
  function readLocalArray(key) {
    const value = readLocalJSON(key, []);
    return Array.isArray(value) ? value : [];
  }
  function readLocalValue(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      reportStorageError(error);
      return null;
    }
  }
  function writeLocalJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      reportStorageError(error);
    }
  }
  function writeLocalValue(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      reportStorageError(error);
    }
  }

  const clockFormatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: guideTimeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const dateFormatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: guideTimeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  function updateClock() {
    const now = new Date();
    els.clock.textContent = clockFormatter.format(now);
    els.date.textContent = dateFormatter.format(now);
  }
  updateClock();
  scheduleStoredReminders();
  setInterval(() => {
    updateClock();
    renderGuide();
  }, 60_000);

  if ("serviceWorker" in navigator) { /* intentionally not registered: streams are never cached */ }

  loadPlaylist();
})();

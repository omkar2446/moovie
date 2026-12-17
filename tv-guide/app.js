"use strict";

(() => {
  const PAGE_SIZE = 30;
  const TIME_ZONE = "Asia/Kolkata";
  const dateFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });
  const datePartsFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const longDateFormatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long"
  });
  const searchInput = document.getElementById("guide-search");
  const dateFilter = document.getElementById("date-filter");
  const grid = document.getElementById("channel-grid");
  const resultsCount = document.getElementById("results-count");
  const coverageNote = document.getElementById("coverage-note");
  const emptyState = document.getElementById("empty-state");
  const loadError = document.getElementById("load-error");
  const pagination = document.getElementById("pagination");
  const pageStatus = document.getElementById("page-status");
  const previousButton = document.getElementById("previous-page");
  const nextButton = document.getElementById("next-page");

  let channels = [];
  let availableDates = [];
  let selectedDate = "";
  let currentPage = 0;

  function dateKey(timestamp) {
    const parts = datePartsFormatter.formatToParts(new Date(timestamp * 1000));
    const values = {};
    for (const part of parts) {
      if (part.type !== "literal") values[part.type] = part.value;
    }
    return `${values.year}-${values.month}-${values.day}`;
  }

  function displayDate(date) {
    return longDateFormatter.format(new Date(`${date}T12:00:00+05:30`));
  }

  function formatTime(timestamp) {
    return dateFormatter.format(new Date(timestamp * 1000));
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function channelDates(channel) {
    const onDay = channel.programmesByDate.get(selectedDate) || [];
    if (!searchInput.value.trim()) return onDay;
    const query = searchInput.value.trim().toLocaleLowerCase();
    if (`${channel.name} ${channel.category} ${channel.language}`.toLocaleLowerCase().includes(query)) {
      return onDay;
    }
    return onDay.filter(programme =>
      `${programme.title} ${programme.description} ${programme.category}`.toLocaleLowerCase().includes(query)
    );
  }

  function matchesChannel(channel, query) {
    return !query || channelDates(channel).length > 0;
  }

  function makeChannelCard(channel, now) {
    const card = element("article", "channel-card");
    const header = element("div", "channel-head");
    const logo = element("div", "channel-logo");
    const initials = channel.name.trim().slice(0, 2).toLocaleUpperCase() || "TV";
    logo.textContent = initials;
    if (channel.icon && /^https?:\/\//i.test(channel.icon)) {
      const image = document.createElement("img");
      image.src = channel.icon;
      image.alt = "";
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      image.addEventListener("error", () => image.remove(), { once: true });
      logo.replaceChildren(image);
    }

    const copy = element("div", "channel-copy");
    copy.append(element("h3", "", channel.name));
    const metadata = [channel.language, channel.category, channel.id].filter(Boolean).join(" · ");
    copy.append(element("span", "channel-meta", metadata));
    header.append(logo, copy);
    card.append(header);

    const list = element("div", "program-list");
    const programmes = channelDates(channel);
    function makeProgramRow(programme) {
      const isNow = selectedDate === dateKey(now) && programme.start <= now && now < programme.stop;
      const row = element("div", `program-row${isNow ? " program-now" : ""}`);
      const time = element("span", "program-time", `${formatTime(programme.start)}–${formatTime(programme.stop)}`);
      const details = element("div", "program-copy");
      const title = element("p", "program-title");
      title.textContent = programme.title;
      if (programme.category) title.append(element("span", "program-category", programme.category));
      details.append(title);
      if (programme.description) {
        details.append(element("p", "program-description", programme.description));
      }
      row.append(time, details);
      return row;
    }

    const today = dateKey(now);
    const currentIndex = selectedDate === today
      ? programmes.findIndex(programme => programme.start <= now && now < programme.stop)
      : -1;
    const nextIndex = selectedDate === today
      ? programmes.findIndex(programme => programme.start > now)
      : -1;
    const previewStart = currentIndex >= 0
      ? currentIndex
      : nextIndex >= 0
        ? nextIndex
        : Math.max(programmes.length - 6, 0);
    const preview = selectedDate === today
      ? programmes.slice(previewStart, previewStart + 6)
      : programmes.slice(0, 6);
    list.replaceChildren(...preview.map(makeProgramRow));
    card.append(list);

    if (programmes.length > 6) {
      const toggle = element("button", "schedule-toggle", `Show full day (${programmes.length})`);
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", "false");
      toggle.addEventListener("click", () => {
        const expanded = toggle.getAttribute("aria-expanded") === "true";
        toggle.setAttribute("aria-expanded", String(!expanded));
        toggle.textContent = expanded ? `Show full day (${programmes.length})` : "Show fewer";
        list.replaceChildren(...(expanded ? preview : programmes).map(makeProgramRow));
      });
      card.append(toggle);
    }
    return card;
  }

  function render() {
    const query = searchInput.value.trim().toLocaleLowerCase();
    const matches = channels.filter(channel => matchesChannel(channel, query));
    const totalPages = Math.ceil(matches.length / PAGE_SIZE);
    currentPage = Math.min(currentPage, Math.max(totalPages - 1, 0));
    const visible = matches.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
    const now = Math.floor(Date.now() / 1000);
    grid.replaceChildren(...visible.map(channel => makeChannelCard(channel, now)));
    resultsCount.textContent = `${matches.length.toLocaleString()} channels · ${matches.reduce((count, channel) => count + channelDates(channel).length, 0).toLocaleString()} programme listings`;
    emptyState.hidden = matches.length > 0;
    pagination.hidden = matches.length <= PAGE_SIZE;
    pageStatus.textContent = totalPages ? `Page ${currentPage + 1} of ${totalPages}` : "";
    previousButton.disabled = currentPage <= 0;
    nextButton.disabled = currentPage >= totalPages - 1;
  }

  function initializeDates() {
    const dates = new Set();
    for (const channel of channels) {
      channel.programmesByDate = new Map();
      for (const programme of channel.programmes) {
        const date = dateKey(programme.start);
        dates.add(date);
        if (!channel.programmesByDate.has(date)) channel.programmesByDate.set(date, []);
        channel.programmesByDate.get(date).push(programme);
      }
    }
    availableDates = Array.from(dates).sort();
    if (!availableDates.length) throw new Error("The guide contains no dated programme listings.");

    const today = dateKey(Math.floor(Date.now() / 1000));
    selectedDate = availableDates.includes(today)
      ? today
      : availableDates.reduce((closest, date) =>
        Math.abs(Date.parse(`${date}T12:00:00+05:30`) - Date.now()) <
          Math.abs(Date.parse(`${closest}T12:00:00+05:30`) - Date.now()) ? date : closest
      );
    dateFilter.replaceChildren(...availableDates.map(date => {
      const option = document.createElement("option");
      option.value = date;
      option.textContent = displayDate(date);
      return option;
    }));
    dateFilter.value = selectedDate;
    dateFilter.disabled = false;
    coverageNote.textContent = `${availableDates.length} days of schedules · ${channels.length.toLocaleString()} channels with listings`;
  }

  async function loadGuide() {
    loadError.hidden = true;
    try {
      const response = await fetch("./guide-data.json.gz");
      if (!response.ok) throw new Error(`Guide data request failed (${response.status}).`);
      if (!response.body || typeof DecompressionStream === "undefined") {
        throw new Error("This browser cannot decompress the local guide data.");
      }
      const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
      const data = await new Response(stream).json();
      if (!Array.isArray(data.channels) || !data.channels.length) {
        throw new Error("The local guide data contains no channels.");
      }
      channels = data.channels;
      initializeDates();
      const requestedChannelId = new URLSearchParams(window.location.search).get("channel");
      const requestedChannel = channels.find(channel => channel.id === requestedChannelId);
      if (requestedChannel) searchInput.value = requestedChannel.name;
      render();
    } catch (error) {
      coverageNote.textContent = "Guide data is unavailable.";
      document.getElementById("load-error-detail").textContent = error.message;
      loadError.hidden = false;
      resultsCount.textContent = "No programme listings loaded.";
    }
  }

  searchInput.addEventListener("input", () => {
    currentPage = 0;
    render();
  });
  dateFilter.addEventListener("change", () => {
    selectedDate = dateFilter.value;
    currentPage = 0;
    render();
  });
  previousButton.addEventListener("click", () => {
    currentPage -= 1;
    render();
    document.querySelector(".guide-section").scrollIntoView({ block: "start", behavior: "smooth" });
  });
  nextButton.addEventListener("click", () => {
    currentPage += 1;
    render();
    document.querySelector(".guide-section").scrollIntoView({ block: "start", behavior: "smooth" });
  });

  loadGuide();
})();

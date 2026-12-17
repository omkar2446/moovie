const INDIA_CATALOG_URL = './india-channels.json'
const INDIA_PLAYLIST_URL = 'https://iptv-org.github.io/iptv/countries/in.m3u'
const EPG_DATA_URL = '../tv-guide/guide-data.json.gz'
const grid = document.querySelector('#channel-grid')
const search = document.querySelector('#channel-search')
const categoryFilter = document.querySelector('#category-filter')
const resultsCount = document.querySelector('#results-count')
const guideStatus = document.querySelector('#guide-status')
const emptyState = document.querySelector('#empty-state')
const loadError = document.querySelector('#load-error')
const video = document.querySelector('#video-player')
const placeholder = document.querySelector('#player-placeholder')
const videoError = document.querySelector('#video-error')
const playerStatus = document.querySelector('#player-status')
const openSource = document.querySelector('#open-source')

let channels = []
let guideChannelsByName = new Map()
let hlsPlayer = null
let selectedChannelId = null
const guideTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

function formatNumber(number) {
  return new Intl.NumberFormat().format(number)
}

function safeHttpsUrl(value) {
  if (!value) return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname ? url.href : ''
  } catch {
    return ''
  }
}

function createLogo(url, title, className) {
  const wrap = document.createElement('span')
  wrap.className = className

  const fallback = document.createElement('span')
  fallback.className = 'channel-logo-fallback'
  fallback.textContent = title.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || 'IN'
  wrap.append(fallback)

  if (!url) return wrap
  const image = document.createElement('img')
  image.src = url
  image.alt = ''
  image.loading = 'lazy'
  image.referrerPolicy = 'no-referrer'
  image.addEventListener('load', () => fallback.remove(), { once: true })
  image.addEventListener('error', () => image.remove(), { once: true })
  wrap.append(image)
  return wrap
}

function channelName(channel) {
  return channel.title.replace(/\s*\(\d{3,4}p\)\s*$/i, '')
}

function normalizeChannelName(value) {
  return value.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function channelQuality(channel) {
  return channel.format || channel.title.match(/\((\d{3,4}p)\)\s*$/i)?.[1] || 'Live stream'
}

function createChannelCard(channel) {
  const card = document.createElement('article')
  card.className = `channel-card${selectedChannelId === channel.id ? ' selected' : ''}`
  const playButton = document.createElement('button')
  playButton.type = 'button'
  playButton.className = 'channel-card-play'
  playButton.setAttribute('aria-label', `Play ${channelName(channel)}`)
  playButton.setAttribute('aria-pressed', String(selectedChannelId === channel.id))
  playButton.addEventListener('click', () => playChannel(channel))

  const main = document.createElement('span')
  main.className = 'channel-card-main'
  main.append(createLogo(channel.logo, channelName(channel), 'channel-logo-wrap'))

  const info = document.createElement('span')
  info.className = 'channel-info'

  const title = document.createElement('span')
  title.className = 'channel-title'
  title.textContent = channelName(channel)

  const quality = document.createElement('span')
  quality.className = 'channel-quality'
  quality.textContent = channelQuality(channel)
  info.append(title, quality)
  main.append(info)

  const bottom = document.createElement('span')
  bottom.className = 'channel-card-bottom'

  const category = document.createElement('span')
  category.className = 'channel-category'
  category.textContent = channel.category

  const watch = document.createElement('span')
  watch.className = 'channel-watch'
  watch.textContent = selectedChannelId === channel.id ? 'Selected' : 'Watch →'

  bottom.append(category, watch)
  playButton.append(main, bottom)
  card.append(playButton)

  if (channel.guide) {
    const now = Math.floor(Date.now() / 1000)
    const schedule = channel.guide.programmes
    const currentIndex = schedule.findIndex(programme => programme.start <= now && now < programme.stop)
    const current = currentIndex >= 0 ? schedule[currentIndex] : null
    const next = currentIndex >= 0
      ? schedule[currentIndex + 1]
      : schedule.find(programme => programme.start > now)
    const preview = document.createElement('div')
    preview.className = 'channel-guide-preview'

    if (current || next) {
      const currentLine = document.createElement('span')
      currentLine.className = 'channel-guide-current'
      currentLine.textContent = current
        ? `NOW · ${guideTimeFormatter.format(new Date(current.start * 1000))} · ${current.title}`
        : `UP NEXT · ${guideTimeFormatter.format(new Date(next.start * 1000))} · ${next.title}`
      preview.append(currentLine)

      if (current && next) {
        const nextLine = document.createElement('span')
        nextLine.className = 'channel-guide-next'
        nextLine.textContent = `Next ${guideTimeFormatter.format(new Date(next.start * 1000))} · ${next.title}`
        preview.append(nextLine)
      }
    } else {
      const unavailable = document.createElement('span')
      unavailable.className = 'channel-guide-next'
      unavailable.textContent = 'No current or upcoming listing'
      preview.append(unavailable)
    }

    const guideUrl = new URL('../tv-guide/', window.location.href)
    guideUrl.searchParams.set('channel', channel.guide.id)
    const guideLink = document.createElement('a')
    guideLink.className = 'channel-guide-link'
    guideLink.href = guideUrl.href
    guideLink.textContent = 'Full TV Guide →'
    guideLink.setAttribute('aria-label', `Full TV Guide for ${channelName(channel)}`)
    card.append(preview, guideLink)
  }
  return card
}

function renderChannels() {
  const query = search.value.trim().toLocaleLowerCase()
  const selectedCategory = categoryFilter.value
  const filtered = channels.filter((channel) => {
    const matchesText = channelName(channel).toLocaleLowerCase().includes(query)
      || channel.category.toLocaleLowerCase().includes(query)
      || channel.id.toLocaleLowerCase().includes(query)
    return matchesText && (selectedCategory === 'all' || channel.category === selectedCategory)
  })

  grid.replaceChildren(...filtered.map(createChannelCard))
  resultsCount.textContent = `Showing ${formatNumber(filtered.length)} of ${formatNumber(channels.length)} Indian channels`
  emptyState.hidden = filtered.length !== 0
  grid.hidden = filtered.length === 0
}

function updateSelectedLogo(channel) {
  const wrap = document.querySelector('#selected-logo-wrap')
  const fallback = document.createElement('span')
  fallback.className = 'selected-logo-fallback'
  fallback.textContent = channelName(channel).replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || 'IN'
  wrap.replaceChildren(fallback)
  if (!channel.logo) return

  const image = new Image()
  image.src = channel.logo
  image.alt = ''
  image.referrerPolicy = 'no-referrer'
  image.addEventListener('load', () => wrap.replaceChildren(image), { once: true })
  image.addEventListener('error', () => image.remove(), { once: true })
}

function setPlayerMessage(message) {
  playerStatus.textContent = message
}

function showPlaybackError(message) {
  videoError.textContent = message
  videoError.hidden = false
  setPlayerMessage('Playback unavailable')
}

function releasePlayer() {
  if (hlsPlayer) {
    hlsPlayer.destroy()
    hlsPlayer = null
  }
  video.pause()
  video.removeAttribute('src')
  video.load()
}

function playChannel(channel) {
  releasePlayer()
  selectedChannelId = channel.id
  placeholder.hidden = true
  videoError.hidden = true
  video.hidden = false
  document.querySelector('#selected-category').textContent = channel.category
  document.querySelector('#selected-title').textContent = channelName(channel)
  updateSelectedLogo(channel)
  openSource.href = channel.url
  document.querySelector('#source-label').textContent = 'Open stream'
  setPlayerMessage('Connecting to the original stream…')
  renderChannels()
  document.querySelector('#watch').scrollIntoView({ behavior: 'smooth', block: 'start' })

  const isHls = /\.m3u8(?:$|[?#])/i.test(channel.url)
  if (isHls && window.Hls?.isSupported()) {
    hlsPlayer = new window.Hls()
    hlsPlayer.loadSource(channel.url)
    hlsPlayer.attachMedia(video)
    hlsPlayer.on(window.Hls.Events.MANIFEST_PARSED, () => {
      setPlayerMessage('Stream ready — press play.')
      video.play().catch(() => setPlayerMessage('Stream ready — press play on the video.'))
    })
    hlsPlayer.on(window.Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) {
        const message = data.details === 'bufferAddCodecError'
          ? 'This stream uses a codec this browser cannot decode. Try opening the stream in a compatible player.'
          : 'This stream could not be played here. It may be offline, restricted, or incompatible.'
        showPlaybackError(message)
      }
    })
    return
  }

  if (isHls && !video.canPlayType('application/vnd.apple.mpegurl')) {
    showPlaybackError('HLS playback support did not load. Try opening the playlist in a compatible player.')
    return
  }

  video.src = channel.url
  video.load()
  video.addEventListener('loadedmetadata', () => {
    setPlayerMessage('Stream ready — press play.')
    video.play().catch(() => setPlayerMessage('Stream ready — press play on the video.'))
  }, { once: true })
}

function populateCategories() {
  const totals = new Map()
  for (const channel of channels) {
    totals.set(channel.category, (totals.get(channel.category) || 0) + 1)
  }

  categoryFilter.replaceChildren(new Option('All categories', 'all'))
  for (const [category] of [...totals].sort((a, b) => a[0].localeCompare(b[0]))) {
    const option = document.createElement('option')
    option.value = category
    option.textContent = category
    categoryFilter.append(option)
  }

  document.querySelector('#category-stat').textContent = formatNumber(totals.size)
}

function parseCatalog(catalog) {
  if (catalog?.country !== 'IN' || !Array.isArray(catalog.channels)) {
    throw new Error('The channel catalog is not an India-only catalog.')
  }

  return catalog.channels
    .filter((channel) => (
      channel.country === 'IN'
      && channel.id
      && channel.title
      && safeHttpsUrl(channel.url)
    ))
    .map((channel) => ({
      id: channel.id,
      title: channel.title,
      country: 'IN',
      category: channel.category || 'Other',
      logo: safeHttpsUrl(channel.logo),
      url: safeHttpsUrl(channel.url),
      format: channel.format || ''
    }))
    .sort((a, b) => a.title.localeCompare(b.title))
}

async function loadGuideData() {
  guideChannelsByName.clear()
  guideStatus.textContent = 'Loading TV schedules…'
  try {
    const response = await fetch(EPG_DATA_URL)
    if (!response.ok) throw new Error(`TV guide request failed: ${response.status}`)
    if (!response.body || typeof DecompressionStream === 'undefined') {
      throw new Error('This browser cannot decompress the TV guide data.')
    }
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
    const data = await new Response(stream).json()
    if (!Array.isArray(data.channels)) throw new Error('The TV guide data has an invalid format.')

    const ambiguousNames = new Set()
    for (const guideChannel of data.channels) {
      const key = normalizeChannelName(guideChannel.name)
      if (!key) continue
      if (guideChannelsByName.has(key)) {
        guideChannelsByName.delete(key)
        ambiguousNames.add(key)
      } else if (!ambiguousNames.has(key)) {
        guideChannelsByName.set(key, guideChannel)
      }
    }

    let matched = 0
    for (const channel of channels) {
      const guide = guideChannelsByName.get(normalizeChannelName(channelName(channel)))
      if (guide) {
        channel.guide = guide
        matched += 1
      }
    }
    guideStatus.textContent = `TV Guide listings for ${formatNumber(matched)} of ${formatNumber(channels.length)} channels`
    renderChannels()
  } catch (error) {
    guideStatus.textContent = 'TV Guide schedules unavailable'
    console.error('Unable to load TV Guide schedules:', error)
  }
}

async function loadIndiaCatalog() {
  loadError.hidden = true
  grid.hidden = true
  resultsCount.textContent = 'Loading Indian channels…'

  try {
    const response = await fetch(INDIA_CATALOG_URL, { cache: 'no-cache' })
    if (!response.ok) throw new Error(`India catalog request failed: ${response.status}`)
    channels = parseCatalog(await response.json())
    if (channels.length === 0) throw new Error('The India catalog contains no playable channels.')

    document.querySelector('#channel-stat').textContent = formatNumber(channels.length)
    document.querySelector('#hero-channel-count').textContent = `${formatNumber(channels.length)} Indian channels to explore`
    populateCategories()
    renderChannels()
    loadGuideData()
  } catch (error) {
    resultsCount.textContent = 'Indian channels could not be loaded.'
    loadError.hidden = false
    console.error('Unable to load the India catalog:', error)
  }
}

video.addEventListener('playing', () => {
  videoError.hidden = true
  setPlayerMessage('Live stream')
})
video.addEventListener('waiting', () => setPlayerMessage('Buffering stream…'))
video.addEventListener('error', () => {
  if (selectedChannelId && videoError.hidden) {
    showPlaybackError('The broadcaster stream is unavailable or cannot be played in this browser.')
  }
})

search.addEventListener('input', renderChannels)
categoryFilter.addEventListener('change', renderChannels)
document.querySelector('#reset-filters').addEventListener('click', () => {
  search.value = ''
  categoryFilter.value = 'all'
  renderChannels()
  search.focus()
})
document.querySelector('#retry-load').addEventListener('click', loadIndiaCatalog)

document.addEventListener('keydown', (event) => {
  if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    event.preventDefault()
    search.focus()
  }
  if (event.key === 'Escape' && document.activeElement === search) {
    search.value = ''
    renderChannels()
    search.blur()
  }
})

const menuToggle = document.querySelector('.menu-toggle')
const mainNav = document.querySelector('.main-nav')
menuToggle.addEventListener('click', () => {
  const isExpanded = menuToggle.getAttribute('aria-expanded') === 'true'
  menuToggle.setAttribute('aria-expanded', String(!isExpanded))
  mainNav.classList.toggle('open', !isExpanded)
})
mainNav.addEventListener('click', (event) => {
  if (event.target.closest('a')) {
    menuToggle.setAttribute('aria-expanded', 'false')
    mainNav.classList.remove('open')
  }
})

loadIndiaCatalog()

const INDIA_PLAYLIST_URL = 'https://iptv-org.github.io/iptv/countries/in.m3u'
const SONY_SAB_OFFICIAL_URL = 'https://www.sonyliv.com/'
const grid = document.querySelector('#channel-grid')
const search = document.querySelector('#channel-search')
const categoryFilter = document.querySelector('#category-filter')
const resultsCount = document.querySelector('#results-count')
const emptyState = document.querySelector('#empty-state')
const loadError = document.querySelector('#load-error')
const video = document.querySelector('#video-player')
const placeholder = document.querySelector('#player-placeholder')
const videoError = document.querySelector('#video-error')
const playerStatus = document.querySelector('#player-status')
const openSource = document.querySelector('#open-source')

let channels = []
let hlsPlayer = null
let selectedChannelId = null

function formatNumber(number) {
  return new Intl.NumberFormat().format(number)
}

function parseAttributes(text) {
  const attributes = {}
  for (const match of text.matchAll(/([\w-]+)="([^"]*)"/g)) {
    attributes[match[1]] = match[2]
  }
  return attributes
}

function findTitleSeparator(line) {
  let inQuotes = false
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '"') inQuotes = !inQuotes
    else if (line[index] === ',' && !inQuotes) return index
  }
  return -1
}

function parsePlaylist(text) {
  const parsed = []
  let pending = null

  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('#EXTINF:')) {
      const separator = findTitleSeparator(line)
      if (separator < 0) {
        pending = null
        continue
      }

      const metadata = line.slice(line.indexOf(':') + 1, separator)
      const attributes = parseAttributes(metadata)
      const title = line.slice(separator + 1).trim()
      pending = { attributes, title }
      continue
    }

    if (!pending || !line || line.startsWith('#')) continue

    try {
      const url = new URL(line.trim())
      if (url.protocol === 'https:' && pending.title) {
        parsed.push({
          id: pending.attributes['tvg-id'] || `${pending.title}-${parsed.length}`,
          title: pending.title,
          category: pending.attributes['group-title'] || 'Other',
          logo: safeImageUrl(pending.attributes['tvg-logo']),
          url: url.href
        })
      }
    } catch {
      // Skip malformed playlist rows rather than making them unplayable cards.
    }
    pending = null
  }

  const unique = new Map()
  for (const channel of parsed) {
    if (!unique.has(channel.id)) unique.set(channel.id, channel)
  }
  return [...unique.values()].sort((a, b) => a.title.localeCompare(b.title))
}

function safeImageUrl(value) {
  if (!value) return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : ''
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

function channelQuality(channel) {
  if (channel.officialUrl) return 'Official provider'
  return channel.title.match(/\((\d{3,4}p)\)\s*$/i)?.[1] || 'Live stream'
}

function createChannelCard(channel) {
  const card = document.createElement('button')
  card.type = 'button'
  card.className = `channel-card${selectedChannelId === channel.id ? ' selected' : ''}`
  card.setAttribute('aria-label', channel.officialUrl
    ? `Open ${channelName(channel)} on SonyLIV`
    : `Play ${channelName(channel)}`)
  card.setAttribute('aria-pressed', String(selectedChannelId === channel.id))
  card.addEventListener('click', () => playChannel(channel))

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
  watch.textContent = selectedChannelId === channel.id
    ? 'Selected'
    : channel.officialUrl ? 'SonyLIV ↗' : 'Watch →'

  bottom.append(category, watch)
  card.append(main, bottom)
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
  if (channel.officialUrl) {
    placeholder.hidden = false
    video.hidden = true
    videoError.hidden = true
    placeholder.querySelector('strong').textContent = `Watch ${channelName(channel)} on SonyLIV`
    placeholder.querySelector('span:last-child').textContent = 'The official provider may require sign-in.'
    document.querySelector('#selected-category').textContent = channel.category
    document.querySelector('#selected-title').textContent = channelName(channel)
    updateSelectedLogo(channel)
    openSource.href = channel.officialUrl
    document.querySelector('#source-label').textContent = 'Open SonyLIV'
    setPlayerMessage('Continue on the official provider')
    renderChannels()
    document.querySelector('#watch').scrollIntoView({ behavior: 'smooth', block: 'start' })
    return
  }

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
        showPlaybackError('This stream could not be played here. It may be offline, restricted, or incompatible.')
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

  for (const [category] of [...totals].sort((a, b) => a[0].localeCompare(b[0]))) {
    const option = document.createElement('option')
    option.value = category
    option.textContent = category
    categoryFilter.append(option)
  }

  document.querySelector('#category-stat').textContent = formatNumber(totals.size)
}

async function loadIndiaPlaylist() {
  loadError.hidden = true
  grid.hidden = true
  resultsCount.textContent = 'Loading Indian channels…'

  try {
    const response = await fetch(INDIA_PLAYLIST_URL, { cache: 'no-cache' })
    if (!response.ok) throw new Error(`India playlist request failed: ${response.status}`)

    const playlistChannels = parsePlaylist(await response.text())
    if (playlistChannels.length === 0) throw new Error('The India playlist contained no secure stream entries.')

    channels = [
      ...playlistChannels.filter((channel) => !/sony[\s-]*sab/i.test(channelName(channel))),
      {
        id: 'sony-sab-official',
        title: 'Sony SAB',
        category: 'Entertainment',
        logo: '',
        officialUrl: SONY_SAB_OFFICIAL_URL
      }
    ].sort((a, b) => a.title.localeCompare(b.title))

    document.querySelector('#channel-stat').textContent = formatNumber(channels.length)
    document.querySelector('#hero-channel-count').textContent = `${formatNumber(channels.length)} Indian channels to explore`
    populateCategories()
    renderChannels()
  } catch (error) {
    resultsCount.textContent = 'India channels could not be loaded.'
    loadError.hidden = false
    console.error('Unable to load the public India playlist:', error)
  }
}

video.addEventListener('playing', () => {
  videoError.hidden = true
  setPlayerMessage('Live stream')
})
video.addEventListener('waiting', () => setPlayerMessage('Buffering stream…'))
video.addEventListener('error', () => {
  if (selectedChannelId) {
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
document.querySelector('#retry-load').addEventListener('click', loadIndiaPlaylist)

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

loadIndiaPlaylist()

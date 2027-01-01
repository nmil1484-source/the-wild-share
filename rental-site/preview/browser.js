import states from './states.json'

/** A short message at the bottom, in place of the browser's own pop-ups */
function notice(text) {
  document.getElementById('preview-notice')?.remove()
  const box = Object.assign(document.createElement('p'), { id: 'preview-notice', textContent: text })
  box.setAttribute('role', 'status')
  document.body.append(box)
  setTimeout(() => box.remove(), 6000)
}

const OFF = 'This is turned off in the preview.'

const location = {
  origin: 'https://thewildshare.com', pathname: '/', search: '',
  set href(_) { notice(OFF) },
}
const visited = [{ pathname: '/', search: '' }]
const read = (path) => {
  const [pathname, search] = path.split('?')
  return { pathname, search: search ? `?${search}` : '' }
}

// The real address can't change inside the page that holds the preview, but its back button still works
const remember = (method, number) => { try { window.history[method]({ preview: number }, '') } catch { /* no back button, then */ } }
let now = 0
const history = {
  pushState(_state, _title, path) {
    now += 1
    visited.splice(now, Infinity, read(path))
    Object.assign(location, visited[now])
    remember('pushState', now)
  },
  replaceState(_state, _title, path) {
    visited[now] = read(path)
    Object.assign(location, visited[now])
  },
}
remember('replaceState', 0)
window.addEventListener('popstate', (e) => {
  now = Math.min(e.state?.preview ?? 0, visited.length - 1)
  Object.assign(location, visited[now])
})

const kept = new Map()

globalThis.preview = {
  location, history, notice,
  storage: {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => kept.set(key, String(value)),
    removeItem: (key) => kept.delete(key),
  },
  geolocation: undefined,
  share: async () => notice('Links to single listings will work once the site is live.'),
  alert: notice,
  confirm: () => true,
  open: () => notice(OFF),
  prompt: () => null,
  fetch: async () => ({ ok: false, json: async () => ({ error: OFF }) }),
  mapStyle: {
    version: 8,
    sources: { states: { type: 'geojson', data: states, attribution: 'Simple map for the preview' } },
    layers: [
      { id: 'water', type: 'background', paint: { 'background-color': '#cfe3ea' } },
      { id: 'land', type: 'fill', source: 'states', paint: { 'fill-color': '#eef3e6' } },
      { id: 'borders', type: 'line', source: 'states', paint: { 'line-color': '#9db39a', 'line-width': 1.2 } },
    ],
  },
}

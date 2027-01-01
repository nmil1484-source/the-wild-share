import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { money } from '../lib/bookings'

const STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const USA = [[-125, 24.5], [-66.9, 49.4]]
const PIN = 'rounded-full border px-3 py-1.5 text-sm font-semibold shadow-md cursor-pointer focus-visible:ring-2 focus-visible:ring-emerald-500'
const COLORS = { true: 'bg-emerald-600 text-white border-emerald-700 z-10', false: 'bg-white text-slate-900 border-slate-300' }

const placeKey = (item) => `${item.latitude},${item.longitude}`

/** Listings in the same town share a point, because we never show where in town they are */
function byPlace(items) {
  const places = new Map()
  for (const item of items) places.set(placeKey(item), [...(places.get(placeKey(item)) || []), item])
  return places
}

const label = (group) => (group.length === 1 ? money(group[0].daily_price).replace('.00', '') : `${group.length} items`)

/** A map with a price at each town. `onSelect` gets the town's listings. Load this file lazily, it is large. */
export default function MapView({ items, center, selected, onSelect, className = 'h-[60vh] min-h-80' }) {
  const box = useRef(null)
  const map = useRef(null)
  const markers = useRef(new Map())
  const select = useRef(onSelect)
  const [failed, setFailed] = useState(false)
  select.current = onSelect

  useEffect(() => {
    let shown
    try {
      shown = new maplibregl.Map({
        container: box.current, style: STYLE, bounds: USA, attributionControl: false,
        cooperativeGestures: true, // so the page still scrolls past the map on a phone
      })
    } catch {
      setFailed(true) // the browser can't draw maps
      return
    }
    shown.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    shown.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Towns from <a href="https://www.geonames.org">GeoNames</a>' }))
    // Without its style there is no map at all. A missing tile later on is not worth a message.
    shown.on('error', () => { if (!shown.isStyleLoaded()) setFailed(true) })
    shown.on('load', () => setFailed(false))
    map.current = shown
    return () => { map.current = null; shown.remove() }
  }, [])

  useEffect(() => {
    if (!map.current) return
    const places = byPlace(items)
    const pins = [...places].map(([key, group]) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label(group)
      button.setAttribute('aria-label', `${label(group)} in ${group[0].location}`)
      button.addEventListener('click', (e) => { e.stopPropagation(); select.current?.(key, group) })
      markers.current.set(key, button)
      return new maplibregl.Marker({ element: button }).setLngLat([group[0].longitude, group[0].latitude]).addTo(map.current)
    })
    const bounds = new maplibregl.LngLatBounds()
    if (center) bounds.extend([center[1], center[0]])
    items.forEach((item) => bounds.extend([item.longitude, item.latitude]))
    map.current.fitBounds(bounds.isEmpty() ? USA : bounds, { padding: 60, maxZoom: 10, animate: false })
    const shownMarkers = markers.current
    return () => { pins.forEach((pin) => pin.remove()); shownMarkers.clear() }
  }, [items, center])

  useEffect(() => {
    markers.current.forEach((button, key) => {
      button.className = `maplibregl-marker ${PIN} ${COLORS[key === selected]}`
      button.setAttribute('aria-pressed', key === selected)
    })
  }, [selected, items, center])

  return (
    <div className={`relative overflow-hidden rounded-xl border bg-slate-100 ${className}`}>
      <div ref={box} role="region" aria-label="Map of listings" className="h-full w-full" />
      {failed && <p role="alert" className="absolute inset-x-4 top-4 rounded-lg border bg-white p-3 text-sm">The map could not load. Use the list instead.</p>}
    </div>
  )
}

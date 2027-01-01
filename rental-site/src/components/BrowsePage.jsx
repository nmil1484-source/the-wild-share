import { lazy, Suspense, useState, useEffect } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { List, LocateFixed, Map as MapIcon, SlidersHorizontal } from 'lucide-react'
import EquipmentCard from './EquipmentCard'
import PlaceInput from './PlaceInput'
import { equipmentAPI, placesAPI } from '../lib/api'
import { errorText } from '../lib/bookings'
import { categories } from '../lib/categories'

const MapView = lazy(() => import('./MapView'))

const PAGE = 24
const EMPTY = { search: '', location: '', within: '', category: '', min_price: '', max_price: '', start_date: '', end_date: '', sort_by: '', view: '' }
const SELECT = 'w-full h-10 md:h-9 px-3 border border-input rounded-md bg-white text-base md:text-sm'

const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD in local time
const filled = (filters) => Object.fromEntries(Object.entries(filters).filter(([, value]) => value))

/** The page address holds the search, so it can be shared and survives the back button */
function fromAddress() {
  const params = new URLSearchParams(window.location.search)
  return Object.fromEntries(Object.keys(EMPTY).map((name) => [name, params.get(name) || '']))
}

export default function BrowsePage({ onOpen }) {
  const [filters, setFilters] = useState(fromAddress)
  const [results, setResults] = useState({ items: null, total: 0 })
  const [problem, setProblem] = useState(null)
  const [picked, setPicked] = useState(null) // { key, items } of a town on the map
  const [locating, setLocating] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  const active = filled(filters)
  const query = new URLSearchParams(active).toString()
  const filterCount = Object.keys(active).filter((name) => !['sort_by', 'view', 'within'].includes(name)).length
  const onMap = filters.view === 'map'
  // Half a date range is not a search yet
  const ready = Boolean(filters.start_date) === Boolean(filters.end_date)
  const request = ready ? query : null

  useEffect(() => {
    window.history.replaceState({}, '', query ? `/browse?${query}` : '/browse')
  }, [query])

  useEffect(() => {
    if (request === null) return
    let current = true
    // Wait for a pause in typing
    const timer = setTimeout(() => {
      const search = Object.fromEntries(new URLSearchParams(request))
      const asMap = search.view === 'map'
      const answer = asMap ? equipmentAPI.searchMap(search) : equipmentAPI.search({ ...search, limit: PAGE })
      answer
        .then(({ data }) => {
          if (!current) return
          setResults({ items: data.equipment, total: data.total_count, near: asMap ? Boolean(data.center) : data.near, center: data.center, asMap, request })
          setPicked(null)
          setProblem(null)
        })
        .catch((err) => { if (current) setProblem(errorText(err, 'We could not load the listings. Please try again.')) })
    }, 250)
    return () => { current = false; clearTimeout(timer) }
  }, [request])

  const loadMore = async () => {
    setLoadingMore(true)
    try {
      const { data } = await equipmentAPI.search({
        ...Object.fromEntries(new URLSearchParams(results.request)), limit: PAGE, offset: results.items.length
      })
      setResults((shown) => {
        if (shown.request !== results.request) return shown
        const seen = new Set(shown.items.map((item) => item.id))
        return { ...shown, items: [...shown.items, ...data.equipment.filter((item) => !seen.has(item.id))], total: data.total_count, done: !data.has_more }
      })
    } catch (err) {
      setProblem(errorText(err, 'We could not load more listings. Please try again.'))
    }
    setLoadingMore(false)
  }

  const set = (name) => (e) => setFilters({ ...filters, [name]: e.target.value })
  const setStart = (e) => {
    const start = e.target.value
    setFilters({ ...filters, start_date: start, end_date: filters.end_date > start ? filters.end_date : '' })
  }
  const dates = filters.start_date && filters.end_date ? { start: filters.start_date, end: filters.end_date } : null
  const { items, total } = results
  const clear = () => setFilters({ ...EMPTY, view: filters.view })

  const findMe = () => {
    const failed = () => { setLocating(false); setProblem('We could not find your location. Type your city instead.') }
    if (!navigator.geolocation) return failed()
    setLocating(true)
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        // About a kilometer is enough to name the town, so the exact spot stays on this device
        const { data } = await placesAPI.nearest(coords.latitude.toFixed(2), coords.longitude.toFixed(2))
        if (!data.places[0]) return failed()
        setFilters((now) => ({ ...now, location: data.places[0], sort_by: 'distance' }))
        setProblem(null)
        setLocating(false)
      } catch { failed() }
    }, failed, { timeout: 10000, maximumAge: 600000 })
  }

  return (
    <>
      <h2 className="text-3xl font-bold mb-6">Browse Equipment</h2>

      <div className="space-y-4 mb-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor="search">What</Label>
            <Input id="search" type="search" className="bg-white" placeholder="Kayak, tent, generator..." value={filters.search} onChange={set('search')} />
          </div>
          <div>
            <Label htmlFor="place">Where</Label>
            <div className="flex gap-2">
              <PlaceInput id="place" type="search" className="bg-white" placeholder="City, state or ZIP" value={filters.location}
                onChange={(location) => setFilters({ ...filters, location, ...(location ? {} : { within: '', sort_by: filters.sort_by === 'distance' ? '' : filters.sort_by }) })} />
              <Button type="button" variant="outline" size="icon" aria-label="Use my location" title="Use my location" className="shrink-0" disabled={locating} onClick={findMe}>
                <LocateFixed className={`h-4 w-4 ${locating ? 'animate-pulse' : ''}`} />
              </Button>
            </div>
          </div>
          <div className={`${moreOpen ? '' : 'hidden'} sm:block`}>
            <Label htmlFor="from">Pickup</Label>
            <Input id="from" type="date" className="bg-white" min={today()} value={filters.start_date} onChange={setStart} />
          </div>
          <div className={`${moreOpen ? '' : 'hidden'} sm:block`}>
            <Label htmlFor="to">Return</Label>
            <Input id="to" type="date" className="bg-white" min={filters.start_date || today()} value={filters.end_date} onChange={set('end_date')} />
          </div>
          <div className={`${moreOpen ? '' : 'hidden'} sm:block`}>
            <Label htmlFor="category-filter">Category</Label>
            <select id="category-filter" className={SELECT} value={filters.category} onChange={set('category')}>
              <option value="">All Categories</option>
              {categories.filter((category) => category.id !== 'all').map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </div>
          <div className={`${moreOpen ? '' : 'hidden'} sm:block`}>
            <Label htmlFor="min-price">Price per day</Label>
            <div className="flex items-center gap-2">
              <Input id="min-price" type="number" min="0" inputMode="decimal" className="bg-white" placeholder="$ Min" value={filters.min_price} onChange={set('min_price')} />
              <span aria-hidden="true">to</span>
              <Input aria-label="Highest price per day" type="number" min="0" inputMode="decimal" className="bg-white" placeholder="$ Max" value={filters.max_price} onChange={set('max_price')} />
            </div>
          </div>
          <div>
            <Label htmlFor="sort">Sort by</Label>
            <select id="sort" className={SELECT} value={filters.sort_by} onChange={set('sort_by')}>
              <option value="">Newest, promoted first</option>
              <option value="price_asc">Price, low to high</option>
              <option value="price_desc">Price, high to low</option>
              <option value="rating">Best rated</option>
              {(results.near || filters.sort_by === 'distance') && <option value="distance">Closest first</option>}
            </select>
          </div>
          {filters.location && results.near && (
            <div>
              <Label htmlFor="within">Distance</Label>
              <select id="within" className={SELECT} value={filters.within} onChange={set('within')}>
                <option value="0">Only this place</option>
                <option value="10">Within 10 miles</option>
                <option value="">Within 25 miles</option>
                <option value="50">Within 50 miles</option>
                <option value="100">Within 100 miles</option>
              </select>
            </div>
          )}
          <div className="flex items-end gap-2">
            <Button variant="outline" className="sm:hidden flex-1" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
              <SlidersHorizontal className="h-4 w-4 mr-2" />{moreOpen ? 'Fewer filters' : 'More filters'}
            </Button>
            {filterCount > 0 && <Button variant="ghost" onClick={clear}>Clear {filterCount === 1 ? 'filter' : `${filterCount} filters`}</Button>}
          </div>
        </div>
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground" aria-live="polite">
          {!ready ? 'Choose both a pickup and a return date to see what is free.'
            : items && `${total} ${total === 1 ? 'item' : 'items'}${dates ? ' free on your dates' : ''}`}
          {onMap && results.asMap && items.length < total && ` (${items.length} on the map)`}
        </p>
          <div role="group" aria-label="Show results as" className="flex shrink-0 rounded-md border bg-white p-0.5">
            {[['', 'List', <List key="icon" />], ['map', 'Map', <MapIcon key="icon" />]].map(([view, name, icon]) => (
              <Button key={name} type="button" size="sm" variant={filters.view === view ? 'default' : 'ghost'} aria-pressed={filters.view === view} onClick={() => setFilters({ ...filters, view })}>
                {icon}{name}
              </Button>
            ))}
          </div>
        </div>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      </div>

      {!items && !problem && <p className="text-center py-12 text-muted-foreground">Loading...</p>}
      {onMap && items && results.asMap && (
        <Suspense fallback={<p className="text-center py-12 text-muted-foreground">Loading the map...</p>}>
          <MapView items={items} center={results.center} selected={picked?.key} onSelect={(key, group) => setPicked({ key, items: group })} />
          <p className="my-4 text-sm text-muted-foreground" aria-live="polite">
            {picked ? `${picked.items.length} ${picked.items.length === 1 ? 'item' : 'items'} in ${picked.items[0].location}` : 'Choose a price to see the item. Points show the town, not the address.'}
          </p>
          {picked && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {picked.items.map((item) => <EquipmentCard key={item.id} item={item} dates={dates} onOpen={onOpen} />)}
            </div>
          )}
        </Suspense>
      )}
      {!onMap && items && !results.asMap && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item) => <EquipmentCard key={item.id} item={item} dates={dates} onOpen={onOpen} />)}
        </div>
      )}
      {items?.length === 0 && (
        <div className="text-center py-12 space-y-4">
          <p className="text-muted-foreground">
            {filterCount > 0 ? 'Nothing matches your search. Try fewer filters or a nearby city.' : 'No equipment is listed yet.'}
          </p>
          {filterCount > 0 && <Button variant="outline" onClick={clear}>Clear Filters</Button>}
        </div>
      )}
      {!onMap && items && !results.asMap && items.length < total && !results.done && (
        <div className="text-center mt-8">
          <Button variant="outline" disabled={loadingMore} onClick={loadMore}>{loadingMore ? 'Loading...' : 'Show More'}</Button>
        </div>
      )}
    </>
  )
}

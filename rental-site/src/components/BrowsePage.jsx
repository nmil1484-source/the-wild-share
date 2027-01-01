import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { SlidersHorizontal } from 'lucide-react'
import EquipmentCard from './EquipmentCard'
import { equipmentAPI } from '../lib/api'
import { errorText } from '../lib/bookings'
import { categories } from '../lib/categories'

const PAGE = 24
const EMPTY = { search: '', location: '', category: '', min_price: '', max_price: '', start_date: '', end_date: '', sort_by: '' }
const SELECT = 'w-full h-9 px-3 border border-input rounded-md bg-white text-sm'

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
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  const active = filled(filters)
  const query = new URLSearchParams(active).toString()
  const filterCount = Object.keys(active).filter((name) => name !== 'sort_by').length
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
      equipmentAPI.search({ ...Object.fromEntries(new URLSearchParams(request)), limit: PAGE })
        .then(({ data }) => {
          if (!current) return
          setResults({ items: data.equipment, total: data.total_count, request })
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
            <Input id="place" type="search" className="bg-white" placeholder="City or state" value={filters.location} onChange={set('location')} />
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
            </select>
          </div>
          <div className="flex items-end gap-2">
            <Button variant="outline" className="sm:hidden flex-1" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
              <SlidersHorizontal className="h-4 w-4 mr-2" />{moreOpen ? 'Fewer filters' : 'More filters'}
            </Button>
            {filterCount > 0 && <Button variant="ghost" onClick={() => setFilters(EMPTY)}>Clear {filterCount === 1 ? 'filter' : `${filterCount} filters`}</Button>}
          </div>
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {!ready ? 'Choose both a pickup and a return date to see what is free.'
            : items && `${total} ${total === 1 ? 'item' : 'items'}${dates ? ' free on your dates' : ''}`}
        </p>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      </div>

      {!items && !problem && <p className="text-center py-12 text-muted-foreground">Loading...</p>}
      {items && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item) => <EquipmentCard key={item.id} item={item} dates={dates} onOpen={onOpen} />)}
        </div>
      )}
      {items?.length === 0 && (
        <div className="text-center py-12 space-y-4">
          <p className="text-muted-foreground">
            {filterCount > 0 ? 'Nothing matches your search. Try fewer filters or a nearby city.' : 'No equipment is listed yet.'}
          </p>
          {filterCount > 0 && <Button variant="outline" onClick={() => setFilters(EMPTY)}>Clear Filters</Button>}
        </div>
      )}
      {items && items.length < total && !results.done && (
        <div className="text-center mt-8">
          <Button variant="outline" disabled={loadingMore} onClick={loadMore}>{loadingMore ? 'Loading...' : 'Show More'}</Button>
        </div>
      )}
    </>
  )
}

import { useState, useEffect, useCallback } from 'react'

const VIEWS = ['browse', 'pricing', 'bookings', 'messages', 'equipment', 'profile', 'admin', 'about', 'contact', 'terms', 'faq', 'terms-of-service', 'privacy-policy']

export const PRIVATE_VIEWS = ['bookings', 'messages', 'equipment', 'profile', 'admin']

const withQuery = (path, params) => {
  const query = new URLSearchParams(Object.entries(params || {}).filter(([, value]) => value)).toString()
  return query ? `${path}?${query}` : path
}

/** `dates` ({ start, end }) carries the days someone searched for over to the listing */
export const listingPath = (id, dates) => withQuery(`/listings/${id}`, dates)

function readPath() {
  const [view, id] = window.location.pathname.split('/').filter(Boolean)
  if (view === 'listings' && /^\d+$/.test(id)) return { view: 'listing', listingId: Number(id) }
  return { view: VIEWS.includes(view) ? view : 'home', listingId: null }
}

/** Keeps the page and its address together, so links can be shared and the back button works */
export function useNavigation() {
  const [place, setPlace] = useState(() => ({ ...readPath(), visit: 0 }))
  const arrive = () => setPlace(({ visit }) => ({ ...readPath(), visit: visit + 1 }))

  useEffect(() => {
    window.addEventListener('popstate', arrive)
    return () => window.removeEventListener('popstate', arrive)
  }, [])

  const go = useCallback((path) => {
    if (path !== window.location.pathname + window.location.search) window.history.pushState({}, '', path)
    arrive()
    window.scrollTo(0, 0)
  }, [])

  const setCurrentView = useCallback((view) => go(view === 'home' ? '/' : `/${view}`), [go])
  const openListing = useCallback((id, dates) => go(listingPath(id, dates)), [go])
  const openSearch = useCallback((filters) => go(withQuery('/browse', filters)), [go])

  // `visit` changes each time a page is opened, even the same one again
  return { currentView: place.view, listingId: place.listingId, visit: place.visit, setCurrentView, openListing, openSearch }
}

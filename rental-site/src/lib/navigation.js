import { useState, useEffect, useCallback } from 'react'

const VIEWS = ['browse', 'pricing', 'bookings', 'saved', 'messages', 'equipment', 'profile', 'admin', 'about', 'contact', 'report', 'terms', 'faq', 'terms-of-service', 'privacy-policy']

export const PRIVATE_VIEWS = ['bookings', 'saved', 'messages', 'equipment', 'profile', 'admin']

const withQuery = (path, params) => {
  const query = new URLSearchParams(Object.entries(params || {}).filter(([, value]) => value)).toString()
  return query ? `${path}?${query}` : path
}

/** `dates` ({ start, end }) carries the days someone searched for over to the listing */
export const listingPath = (id, dates) => withQuery(`/listings/${id}`, dates)

export const profilePath = (id) => `/people/${id}`

/** For links: stay in the app, but let people open a new tab */
export const openHere = (e, open) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return
  e.preventDefault()
  open()
}

/** For links deep inside a page, where the functions from useNavigation() are out of reach */
export const visit = (path) => {
  window.history.pushState({}, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

function readPath() {
  const [view, id] = window.location.pathname.split('/').filter(Boolean)
  if (view === 'listings' && /^\d+$/.test(id)) return { view: 'listing', id: Number(id) }
  if (view === 'people' && /^\d+$/.test(id)) return { view: 'person', id: Number(id) }
  if (view === 'sign' && id) return { view: 'sign', id }
  return { view: VIEWS.includes(view) ? view : 'home', id: null }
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
  const openProfile = useCallback((id) => go(profilePath(id)), [go])
  const openSearch = useCallback((filters) => go(withQuery('/browse', filters)), [go])

  // `visit` changes each time a page is opened, even the same one again
  return { currentView: place.view, pageId: place.id, visit: place.visit, setCurrentView, openListing, openProfile, openSearch }
}

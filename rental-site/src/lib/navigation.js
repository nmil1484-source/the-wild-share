import { useState, useEffect, useCallback } from 'react'

const VIEWS = ['browse', 'pricing', 'bookings', 'messages', 'equipment', 'profile', 'admin', 'about', 'contact', 'terms', 'faq', 'terms-of-service', 'privacy-policy']

export const PRIVATE_VIEWS = ['bookings', 'messages', 'equipment', 'profile', 'admin']

export const listingPath = (id) => `/listings/${id}`

function readPath() {
  const [view, id] = window.location.pathname.split('/').filter(Boolean)
  if (view === 'listings' && /^\d+$/.test(id)) return { view: 'listing', listingId: Number(id) }
  return { view: VIEWS.includes(view) ? view : 'home', listingId: null }
}

/** Keeps the page and its address together, so links can be shared and the back button works */
export function useNavigation() {
  const [place, setPlace] = useState(readPath)

  useEffect(() => {
    const onBack = () => setPlace(readPath())
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  }, [])

  const go = useCallback((path) => {
    if (path !== window.location.pathname) window.history.pushState({}, '', path)
    setPlace(readPath())
    window.scrollTo(0, 0)
  }, [])

  const setCurrentView = useCallback((view) => go(view === 'home' ? '/' : `/${view}`), [go])
  const openListing = useCallback((id) => go(listingPath(id)), [go])

  return { currentView: place.view, listingId: place.listingId, setCurrentView, openListing }
}

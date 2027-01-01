import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { savedAPI } from './api'

const SavedContext = createContext({ ids: new Set(), toggle: () => {} })
export const SavedProvider = SavedContext.Provider
export const useSaved = () => useContext(SavedContext)

/** Which listings the signed-in person saved. `onSignIn` runs when a visitor tries to save one. */
export function useSavedItems(userId, onSignIn) {
  const [ids, setIds] = useState(new Set())

  useEffect(() => {
    setIds(new Set())
    if (!userId) return
    let current = true
    savedAPI.getAll().then(({ data }) => { if (current) setIds(new Set(data.map((item) => item.id))) }).catch(() => {})
    return () => { current = false }
  }, [userId])

  const toggle = useCallback(async (id) => {
    if (!userId) return onSignIn()
    const save = !ids.has(id)
    const mark = (saved) => setIds((before) => {
      const after = new Set(before)
      if (saved) after.add(id)
      else after.delete(id)
      return after
    })
    mark(save)
    try {
      await (save ? savedAPI.add(id) : savedAPI.remove(id))
    } catch {
      mark(!save)
    }
  }, [userId, ids, onSignIn])

  return useMemo(() => ({ ids, toggle }), [ids, toggle])
}

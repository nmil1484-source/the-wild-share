import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button.jsx'

const scripts = (html) => (html.match(/\/assets\/index-[\w-]+\.js/g) || []).join()
const EVERY = 5 * 60 * 1000

/** A page left open keeps running the old site after an update, so offer to refresh it */
export default function NewVersionNotice() {
  const [isOld, setIsOld] = useState(false)

  useEffect(() => {
    const mine = scripts(document.documentElement.innerHTML)
    if (!mine || isOld) return
    let checked = Date.now()
    const check = async () => {
      if (document.hidden || Date.now() - checked < EVERY) return
      checked = Date.now()
      try {
        const now = scripts(await (await fetch('/', { cache: 'no-store' })).text())
        if (now && now !== mine) setIsOld(true)
      } catch {
        // Offline. Look again next time.
      }
    }
    const timer = setInterval(check, EVERY)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [isOld])

  if (!isOld) return null
  return (
    <div role="status" className="fixed inset-x-4 bottom-20 z-50 mx-auto flex max-w-md items-center justify-between gap-4 rounded-lg bg-slate-900 p-4 text-sm text-white shadow-lg md:bottom-6">
      The site was updated.
      <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>Refresh</Button>
    </div>
  )
}

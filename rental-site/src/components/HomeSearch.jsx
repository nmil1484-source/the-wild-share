import { useState } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Search } from 'lucide-react'

export default function HomeSearch({ onSearch }) {
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('')
  const box = 'flex-1 min-w-0 px-4 py-3 text-slate-900 placeholder:text-slate-500 bg-transparent rounded-lg focus-visible:outline-2 focus-visible:outline-emerald-600'

  return (
    <form
      className="mx-auto flex max-w-2xl flex-col gap-1 rounded-xl bg-white p-2 shadow-lg sm:flex-row"
      onSubmit={(e) => { e.preventDefault(); onSearch({ search: search.trim(), location: location.trim() }) }}
    >
      <input className={box} aria-label="What do you need?" placeholder="What do you need?" value={search} onChange={(e) => setSearch(e.target.value)} />
      <input className={`${box} border-t sm:border-t-0 sm:border-l`} aria-label="City or state" placeholder="City, state or ZIP" value={location} onChange={(e) => setLocation(e.target.value)} />
      <Button type="submit" size="lg" className="h-12 bg-emerald-600 hover:bg-emerald-700"><Search className="h-5 w-5 mr-2" />Search</Button>
    </form>
  )
}

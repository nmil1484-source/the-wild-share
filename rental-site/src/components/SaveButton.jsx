import { Heart } from 'lucide-react'
import { useSaved } from '../lib/saved'

export default function SaveButton({ item, className = '' }) {
  const { ids, toggle } = useSaved()
  const saved = ids.has(item.id)
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Save ${item.name}`}
      onClick={() => toggle(item.id)}
      className={`rounded-full border bg-white p-2 shadow-sm hover:bg-slate-50 ${className}`}
    >
      <Heart className={`h-5 w-5 ${saved ? 'fill-red-500 text-red-500' : 'text-slate-700'}`} />
    </button>
  )
}

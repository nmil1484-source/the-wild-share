import { Star } from 'lucide-react'

/** "★ 4.8 (12 reviews)", or nothing until there is a review */
export function Rating({ value, count }) {
  if (!value) return null
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" aria-hidden="true" />
      <span className="sr-only">Rated</span>
      <span className="font-semibold">{value.toFixed(1)}</span>
      {count > 0 && <span className="text-muted-foreground">({count} {count === 1 ? 'review' : 'reviews'})</span>}
    </span>
  )
}

export function Stars({ value }) {
  return (
    <span className="inline-flex" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star key={star} className={`h-4 w-4 ${star <= value ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'}`} />
      ))}
    </span>
  )
}

import { Badge } from '@/components/ui/badge.jsx'
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { Mountain, Shield } from 'lucide-react'
import SaveButton from './SaveButton'
import { Rating } from './Stars'
import { categoryName } from '../lib/categories'
import { listingPath, openHere, profilePath, visit } from '../lib/navigation'

/** Gray shapes where cards will be, so the page doesn't jump when they arrive */
export function LoadingCards({ count = 6 }) {
  return (
    <div role="status" aria-label="Loading listings" className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="animate-pulse overflow-hidden rounded-xl border bg-white">
          <div className="aspect-[4/3] bg-slate-200" />
          <div className="space-y-3 p-6">
            <div className="h-5 w-2/3 rounded bg-slate-200" />
            <div className="h-4 w-full rounded bg-slate-200" />
            <div className="h-5 w-1/4 rounded bg-slate-200" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** One listing in a grid. The whole card opens its page, with `dates` already chosen if given. */
export default function EquipmentCard({ item, dates, onOpen }) {
  return (
    <Card className="relative overflow-hidden hover:shadow-lg transition-shadow pt-0 gap-4">
      <div className="aspect-[4/3] bg-slate-200 relative">
        {item.image_urls.length > 0 ? (
          <img src={item.image_urls[0]} alt="" loading="lazy" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Mountain className="h-16 w-16 text-slate-400" />
          </div>
        )}
        {(item.is_boosted || item.is_homepage_featured) && (
          <Badge className="absolute top-2 left-2 bg-amber-500 text-black">Promoted</Badge>
        )}
        <Badge className="absolute top-2 right-2 bg-emerald-600">{categoryName(item.category)}</Badge>
        <SaveButton item={item} className="absolute bottom-2 right-2 z-10" />
      </div>
      <CardHeader>
        <div className="flex justify-between gap-2">
          <CardTitle className="text-lg leading-tight">
            <a href={listingPath(item.id, dates)} onClick={(e) => openHere(e, () => onOpen(item.id, dates))} className="after:absolute after:inset-0">{item.name}</a>
          </CardTitle>
          <Rating value={item.average_rating} />
        </div>
        <CardDescription className="line-clamp-2">{item.description}</CardDescription>
        {item.location && <p className="text-sm text-muted-foreground">📍 {item.location}{item.miles_away > 0 && `, ${item.miles_away} ${item.miles_away === 1 ? 'mile' : 'miles'} away`}</p>}
      </CardHeader>
      <CardFooter className="mt-auto flex justify-between items-center gap-2">
        <span><span className="text-lg font-bold text-emerald-600">${item.daily_price}</span><span className="text-sm text-muted-foreground"> / day</span></span>
        {item.owner && (
          <span className="flex items-center gap-1 text-sm text-muted-foreground truncate">
            <a href={profilePath(item.owner.id)} title={`See ${item.owner.name}'s page`} className="relative z-10 truncate underline hover:text-emerald-700" onClick={(e) => openHere(e, () => visit(profilePath(item.owner.id)))}>{item.owner.name}</a>
            {item.owner.is_identity_verified && <Shield className="h-3.5 w-3.5 text-emerald-600" aria-label="Identity verified" />}
          </span>
        )}
      </CardFooter>
    </Card>
  )
}

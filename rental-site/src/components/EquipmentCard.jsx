import { Badge } from '@/components/ui/badge.jsx'
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { Mountain, Shield } from 'lucide-react'
import { Rating } from './Stars'
import { categoryName } from '../lib/categories'
import { listingPath } from '../lib/navigation'

/** One listing in a grid. The whole card opens its page, with `dates` already chosen if given. */
export default function EquipmentCard({ item, dates, onOpen }) {
  const open = (e) => {
    // Let people open listings in a new tab
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    onOpen(item.id, dates)
  }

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
      </div>
      <CardHeader>
        <div className="flex justify-between gap-2">
          <CardTitle className="text-lg leading-tight">
            <a href={listingPath(item.id, dates)} onClick={open} className="after:absolute after:inset-0">{item.name}</a>
          </CardTitle>
          <Rating value={item.average_rating} />
        </div>
        <CardDescription className="line-clamp-2">{item.description}</CardDescription>
        {item.location && <p className="text-sm text-muted-foreground">📍 {item.location}</p>}
      </CardHeader>
      <CardFooter className="mt-auto flex justify-between items-center gap-2">
        <span><span className="text-lg font-bold text-emerald-600">${item.daily_price}</span><span className="text-sm text-muted-foreground"> / day</span></span>
        {item.owner && (
          <span className="flex items-center gap-1 text-sm text-muted-foreground truncate">
            {item.owner.name}
            {item.owner.is_identity_verified && <Shield className="h-3.5 w-3.5 text-emerald-600" aria-label="Identity verified" />}
          </span>
        )}
      </CardFooter>
    </Card>
  )
}

import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Button } from '@/components/ui/button.jsx'
import { Stars } from './Stars'

/** `about` says whose page this is: the item's reviews lead with the item, the owner's with the owner */
export default function Reviews({ reviews, about = 'item' }) {
  const [showAll, setShowAll] = useState(false)
  if (reviews.length === 0) {
    return <p className="text-muted-foreground">No reviews yet. Only people who rented and paid here can leave one.</p>
  }
  return (
    <div className="space-y-6">
      {(showAll ? reviews : reviews.slice(0, 4)).map((review) => (
        <div key={review.id} className="space-y-1">
          <div className="flex items-center gap-3">
            <span className="font-semibold">{review.reviewer_name}</span>
            <span className="text-sm text-muted-foreground">{format(parseISO(review.created_at), 'MMMM yyyy')}</span>
          </div>
          <Stars value={about === 'owner' ? review.owner_rating : review.equipment_rating} />
          {about === 'owner' ? (
            <>
              <p className="text-sm text-muted-foreground">Rented {review.equipment_name}</p>
              {review.owner_review && <p className="whitespace-pre-line break-words">{review.owner_review}</p>}
            </>
          ) : (
            <>
              {review.equipment_review && <p className="whitespace-pre-line break-words">{review.equipment_review}</p>}
              {review.owner_review && <p className="whitespace-pre-line break-words text-muted-foreground">About the owner: {review.owner_review}</p>}
            </>
          )}
        </div>
      ))}
      {reviews.length > 4 && !showAll && (
        <Button variant="outline" onClick={() => setShowAll(true)}>Show all {reviews.length} reviews</Button>
      )}
    </div>
  )
}

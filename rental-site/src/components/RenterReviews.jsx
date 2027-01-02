import { useEffect, useState } from 'react'
import { Star } from 'lucide-react'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { Stars } from './Stars'
import { reviewsAPI } from '../lib/api'
import { dateText, errorText } from '../lib/bookings'

/** What other owners said about a renter */
export function RenterReviewsDialog({ booking, onClose }) {
  const [reviews, setReviews] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    reviewsAPI.getRenterReviews(booking.id).then(({ data }) => setReviews(data))
      .catch(() => setError('We could not load the reviews. Please try again.'))
  }, [booking.id])

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Reviews of {booking.renter.name}</DialogTitle>
          <DialogDescription>From owners they rented from on The Wild Share.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!reviews && !error && <p className="text-sm text-muted-foreground">Loading...</p>}
        <ul className="divide-y">
          {reviews?.map((review) => (
            <li key={review.id} className="py-3 space-y-1 text-sm">
              <p className="flex flex-wrap items-center gap-2"><Stars value={review.rating} /><strong>{review.reviewer_name}</strong><span className="text-muted-foreground">{dateText(review.created_at.slice(0, 10))}</span></p>
              {review.text && <p className="whitespace-pre-line break-words">{review.text}</p>}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

/** The owner reviews the person who rented from them */
export function ReviewRenterDialog({ booking, onClose, onSent }) {
  const [rating, setRating] = useState(0)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await reviewsAPI.reviewRenter(booking.id, { rating, text })
      onSent()
    } catch (err) {
      setError(errorText(err, 'We could not save your review. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Review {booking.renter.name}</DialogTitle>
          <DialogDescription>They can see it, and so can other owners they ask to rent from. You cannot change it later.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset>
            <legend className="text-sm font-medium mb-2">How was it renting to them?</legend>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <label key={star} className="relative cursor-pointer rounded focus-within:ring-2 focus-within:ring-emerald-600">
                  <input type="radio" name="rating" required value={star} checked={rating === star} onChange={() => setRating(star)} className="sr-only" />
                  <span className="sr-only">{star} {star === 1 ? 'star' : 'stars'}</span>
                  <Star aria-hidden="true" className={`h-9 w-9 ${star <= rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'}`} />
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <Label htmlFor="renter_review">Anything to add? (optional)</Label>
            <Textarea id="renter_review" maxLength={2000} placeholder="Were they on time? Did they look after your gear?" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1" disabled={busy || !rating}>{busy ? 'Saving...' : 'Post Review'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

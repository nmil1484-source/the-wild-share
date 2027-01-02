import { useState } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { bookingsAPI } from '../lib/api'
import { dateText, errorText } from '../lib/bookings'

/** An owner agrees to a later return date */
export default function ExtendDialog({ booking, onClose, onSent }) {
  const [day, setDay] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await bookingsAPI.extend(booking.id, day)
      onSent()
    } catch (err) {
      setError(errorText(err, 'We could not change the return date. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Give More Time</DialogTitle>
          <DialogDescription>
            It is due back on {dateText(booking.due_back)}. Late fees will count from the new date, and we email the renter. The extra days are free. To be paid for them, ask the renter to send a new request instead.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="new_return">New return date</Label>
            <Input id="new_return" type="date" required min={booking.due_back} value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">Not Now</Button>
            <Button type="submit" disabled={busy} className="flex-1">{busy ? 'Saving...' : 'Change Return Date'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

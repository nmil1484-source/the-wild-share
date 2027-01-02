import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { BookingAgreements } from './Agreement'
import CardForm from './CardForm'
import RentalTermsNote from './RentalTermsNote'
import { bookingsAPI } from '../lib/api'
import { CANCELLATION_RULES, dateRange, errorText, lateFeeText, money } from '../lib/bookings'

const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD in local time

export function PriceSummary({ price }) {
  return (
    <div className="bg-muted p-4 rounded-lg space-y-2 text-sm">
      <div className="flex justify-between font-semibold">
        <span>Rental price ({price.total_days} {price.total_days === 1 ? 'day' : 'days'})</span>
        <span>{money(price.total_cost)}</span>
      </div>
      <p className="text-muted-foreground">
        This is all you pay. No added fees.
      </p>
      {price.deposit_amount > 0 && (
        <p className="text-muted-foreground">
          No deposit to pay. If the item is damaged, lost or not returned, the most your card can be charged is {money(price.deposit_amount)}, and only after we review it.
        </p>
      )}
      {price.late_daily_fee > 0 && <p className="text-muted-foreground">{lateFeeText(price.late_daily_fee)}</p>}
    </div>
  )
}

/** Check the dates and price, then add a card. Pass `booking` to finish one that still needs a card. */
export default function BookingRequestDialog({ equipment, dates, booking: unfinished, onClose, onSent }) {
  const [startDate, setStartDate] = useState(dates?.start || '')
  const [endDate, setEndDate] = useState(dates?.end || '')
  const [estimate, setEstimate] = useState(null)
  const [booking, setBooking] = useState(unfinished || null)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setEstimate(null)
    setError(null)
    if (!startDate || !endDate) return
    let active = true
    bookingsAPI.getEstimate(equipment.id, startDate, endDate)
      .then(({ data }) => { if (active) setEstimate(data) })
      .catch((err) => { if (active) setError(errorText(err, 'We could not work out the price. Please try again.')) })
    return () => { active = false }
  }, [equipment.id, startDate, endDate])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const { data } = await bookingsAPI.create({ equipment_id: equipment.id, start_date: startDate, end_date: endDate })
      setBooking(data.booking)
    } catch (err) {
      setError(errorText(err, 'We could not start your request. Please try again.'))
    }
    setSaving(false)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Request to Book {equipment.name}</DialogTitle>
          <DialogDescription>
            {booking ? dateRange(booking.start_date, booking.end_date) : 'The owner will accept or decline your dates.'}
          </DialogDescription>
        </DialogHeader>

        {booking ? (
          <BookingAgreements booking={booking} onClose={onClose}>
            <div className="space-y-4">
              <PriceSummary price={booking} />
              <CardForm booking={booking} onSent={onSent} onClose={onClose} />
            </div>
          </BookingAgreements>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="start_date">Pickup Date</Label>
                <Input id="start_date" type="date" required min={today()}
                  value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="end_date">Return Date</Label>
                <Input id="end_date" type="date" required min={startDate || today()}
                  value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </div>

            {estimate && <PriceSummary price={estimate} />}
            {estimate && !estimate.available && (
              <p role="alert" className="text-sm text-destructive">This item is not available for some of these dates.</p>
            )}

            <div className="border border-emerald-200 bg-emerald-50 rounded-lg p-4 text-sm space-y-2">
              <p className="font-semibold text-emerald-900">You are charged only if the owner accepts</p>
              <p className="text-emerald-800">
                We hold the money until the day after your return date, so you can report a problem before the owner is paid.
                The owner has 24 hours to answer. You get the pickup address once they accept.
              </p>
              <p className="font-semibold text-emerald-900">If you cancel after that</p>
              <ul className="text-emerald-800">
                {CANCELLATION_RULES.map(([when, refund]) => (
                  <li key={when} className="flex justify-between gap-4"><span>{when}</span><span className="text-right">{refund}</span></li>
                ))}
              </ul>
            </div>

            <RentalTermsNote />

            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

            <div className="flex gap-3">
              <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
              <Button type="submit" disabled={saving || !estimate?.available} className="flex-1">
                {saving ? 'Saving...' : 'Continue to Card'}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

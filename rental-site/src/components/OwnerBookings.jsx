import { useState } from 'react'
import { Badge } from '@/components/ui/badge.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { bookingsAPI } from '../lib/api'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { useAgreements } from '../lib/agreements'
import { BookingAgreements, SignedAgreementsDialog } from './Agreement'
import ReportDialog from './ReportDialog'
import { RenterReviewsDialog, ReviewRenterDialog } from './RenterReviews'
import { Rating, Stars } from './Stars'
import { BOOKING_STATUS, contactLine, dateRange, errorText, money } from '../lib/bookings'

const ACTIONS = {
  pending: [
    { status: 'confirmed', label: 'Accept' },
    { status: 'declined', label: 'Decline', variant: 'outline' },
  ],
  confirmed: [
    { status: 'active', label: 'Mark as Picked Up' },
    { status: 'cancelled', label: 'Cancel Booking', variant: 'outline', confirm: 'Cancel this booking? The renter gets a full refund.' },
  ],
  active: [{ status: 'completed', label: 'Mark as Returned' }],
}

const DAMAGE_STATUS = { requested: 'waiting for our review', charged: 'approved and paid', rejected: 'not approved' }

const canReportDamage = (booking) =>
  ['active', 'completed'].includes(booking.status) && booking.deposit_amount > 0 && !booking.damage_status

const payoutNote = (booking) => {
  if (booking.owner_paid) return ' (paid)'
  return booking.paid && booking.owner_payout > 0 ? ` (on ${booking.payout_date})` : ''
}

// Group title -> the statuses in it
const GROUPS = [
  ['Needs your answer', ['pending']],
  ['Out now', ['active']],
  ['Coming up', ['confirmed']],
  ['Past', ['completed', 'declined', 'cancelled', 'expired']],
]

export default function OwnerBookings({ bookings, onChange, onMessage }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [damaged, setDamaged] = useState(null)
  const [accepting, setAccepting] = useState(null)
  const [signed, setSigned] = useState(null)
  const [reading, setReading] = useState(null)
  const [reviewing, setReviewing] = useState(null)
  const hasAgreements = Boolean(useAgreements().rental)

  const update = async (booking, action) => {
    if (action.confirm && !confirm(action.confirm)) return
    setAccepting(null)
    setBusy(true)
    setError(null)
    try {
      await bookingsAPI.updateStatus(booking.id, action.status)
    } catch (err) {
      setError(errorText(err, 'We could not update the booking. Please try again.'))
    }
    await onChange()
    setBusy(false)
  }

  const card = (booking) => (
        <Card key={booking.id}>
          <CardHeader>
            <div className="flex justify-between items-start gap-4">
              <div>
                <CardTitle>{booking.equipment?.name}</CardTitle>
                <CardDescription>{dateRange(booking.start_date, booking.end_date)}</CardDescription>
              </div>
              <Badge className={BOOKING_STATUS[booking.status]?.color}>
                {booking.status === 'pending' ? 'New request' : BOOKING_STATUS[booking.status]?.label || booking.status}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="text-sm space-y-1">
            <p className="flex flex-wrap items-center gap-x-2">
              <span><strong>Renter:</strong> {booking.renter?.name}{booking.renter?.is_identity_verified && ' (ID verified)'}</span>
              {booking.renter?.review_count > 0
                ? <button type="button" className="underline" onClick={() => setReading(booking)}><Rating value={booking.renter.rating} count={booking.renter.review_count} /></button>
                : <span className="text-muted-foreground">No reviews from owners yet</span>}
            </p>
            {booking.renter?.email && <p><strong>Contact:</strong> {contactLine(booking.renter)}</p>}
            <p><strong>Renter pays:</strong> {money(booking.total_cost)}{booking.refund_amount > 0 && `, refunded ${money(booking.refund_amount)}`}</p>
            <p><strong>You receive:</strong> {money(booking.owner_payout)} after the {booking.fee_percent}% service fee{payoutNote(booking)}</p>
            {booking.deposit_amount > 0 && <p><strong>Damage limit:</strong> up to {money(booking.deposit_amount)} for approved damage</p>}
            {booking.problem_status === 'open' && <p className="text-amber-700">The renter reported a problem, so your payout is on hold: {booking.problem_note}</p>}
            {booking.renter_review && <p className="flex flex-wrap items-center gap-2"><strong>Your review:</strong> <Stars value={booking.renter_review.rating} /> {booking.renter_review.text}</p>}
            {booking.damage_status && <p><strong>Damage report:</strong> {money(booking.damage_amount)}, {DAMAGE_STATUS[booking.damage_status]}</p>}
          </CardContent>
          <CardFooter className="flex gap-2 flex-wrap">
            {(ACTIONS[booking.status] || []).map((action) => (
              <Button key={action.status} size="sm" variant={action.variant} disabled={busy} 
                onClick={() => (hasAgreements && action.status === 'confirmed' ? setAccepting(booking) : update(booking, action))}>
                {action.label}
              </Button>
            ))}
            <Button size="sm" variant="outline" onClick={() => onMessage(booking.equipment, booking.renter)}>Message Renter</Button>
            {hasAgreements && booking.status !== 'pending' && <Button size="sm" variant="outline" onClick={() => setSigned(booking)}>Agreements</Button>}
            {booking.can_review_renter && <Button size="sm" onClick={() => setReviewing(booking)}>Review Renter</Button>}
            {canReportDamage(booking) && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setDamaged(booking)}>Report Damage</Button>
            )}
          </CardFooter>
        </Card>
  )

  if (bookings.length === 0) {
    return <p className="text-center text-muted-foreground py-8">No requests yet. They show up here, and we email you about each one.</p>
  }

  return (
    <div className="space-y-8">
      <p className="text-sm text-muted-foreground">
        Accepting a request charges the renter's card. We pay you the day after pickup. Requests expire after 6 days.
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {GROUPS.map(([title, statuses]) => {
        const group = bookings.filter((booking) => statuses.includes(booking.status))
        return group.length > 0 && (
          <section key={title} className="space-y-4">
            <h3 className="text-xl font-semibold">{title}</h3>
            {group.map(card)}
          </section>
        )
      })}
      {reading && <RenterReviewsDialog booking={reading} onClose={() => setReading(null)} />}
      {reviewing && <ReviewRenterDialog booking={reviewing} onClose={() => setReviewing(null)} onSent={() => { setReviewing(null); onChange() }} />}
      {signed && <SignedAgreementsDialog booking={signed} onClose={() => setSigned(null)} />}
      {accepting && (
        <Dialog open onOpenChange={(open) => { if (!open) setAccepting(null) }}>
          <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Accept this request</DialogTitle>
              <DialogDescription>{accepting.equipment?.name}, {accepting.start_date} to {accepting.end_date}</DialogDescription>
            </DialogHeader>
            <BookingAgreements booking={accepting} onClose={() => setAccepting(null)}>
              <p className="text-sm">The renter pays {money(accepting.total_cost)}, and you receive {money(accepting.owner_payout)}.</p>
              <Button onClick={() => update(accepting, ACTIONS.pending[0])}>Accept and Charge the Renter</Button>
            </BookingAgreements>
          </DialogContent>
        </Dialog>
      )}
      {damaged && (
        <ReportDialog kind="damage" booking={damaged} onClose={() => setDamaged(null)} onSent={() => { setDamaged(null); onChange() }} />
      )}
    </div>
  )
}

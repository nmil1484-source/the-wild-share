import { useState } from 'react'
import { Badge } from '@/components/ui/badge.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { bookingsAPI } from '../lib/api'
import { Camera } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { useAgreements } from '../lib/agreements'
import { BookingAgreements, SignedAgreementsDialog } from './Agreement'
import { ConditionPhotos, ConditionPhotosDialog } from './ConditionPhotos'
import ExtendDialog from './ExtendDialog'
import ReportDialog from './ReportDialog'
import { ask } from '../lib/popups'
import { RenterReviewsDialog, ReviewRenterDialog } from './RenterReviews'
import { Rating, Stars } from './Stars'
import { bookingBadge, dateRange, dateText, errorText, money, monthText, phoneText, returnText } from '../lib/bookings'

const ACTIONS = {
  pending: [
    { status: 'confirmed', label: 'Accept' },
    { status: 'declined', label: 'Decline', variant: 'outline' },
  ],
  confirmed: [
    { status: 'active', label: 'Mark as Picked Up' },
    { status: 'cancelled', label: 'Cancel Booking', variant: 'ghost', className: 'text-destructive sm:ml-auto sm:order-last', confirm: 'Cancel this booking? The renter gets a full refund.' },
  ],
  active: [{ status: 'completed', label: 'Mark as Returned' }],
}

const REPORT_STATUS = { requested: 'waiting for our review', charged: 'approved and paid', rejected: 'not approved' }

const canReportDamage = (booking) =>
  ['active', 'completed'].includes(booking.status) && booking.deposit_amount > 0 && !booking.damage_status

const hasPhotos = (booking, stage) => booking.condition_photos.some((photo) => photo.stage === stage && photo.by === 'owner')

const payoutNote = (booking) => {
  if (booking.owner_paid) return ' (paid)'
  return booking.paid && booking.owner_payout > 0 ? ` (on ${dateText(booking.payout_date)})` : ''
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
  const [reporting, setReporting] = useState(null) // { booking, kind }
  const [photographing, setPhotographing] = useState(null) // { booking, stage, action }
  const [extending, setExtending] = useState(null)
  const [accepting, setAccepting] = useState(null)
  const [signed, setSigned] = useState(null)
  const [reading, setReading] = useState(null)
  const [reviewing, setReviewing] = useState(null)
  const hasAgreements = Boolean(useAgreements().rental)

  const update = async (booking, action) => {
    if (action.confirm && !await ask(action.confirm, action.label)) return
    setAccepting(null)
    setPhotographing(null)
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

  // Accepting may need signatures, and pickup and return ask for photos first
  const start = (booking, action) => {
    if (action.status === 'confirmed' && hasAgreements) setAccepting(booking)
    else if (action.status === 'active') setPhotographing({ booking, stage: 'pickup', action })
    else if (action.status === 'completed') setPhotographing({ booking, stage: 'return', action })
    else update(booking, action)
  }

  const finishPhotos = () => {
    setPhotographing(null)
    onChange()
  }

  const card = (booking) => (
        <Card key={booking.id}>
          <CardHeader>
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:gap-4">
              <div className="flex min-w-0 gap-4">
                {booking.equipment?.image_urls?.[0] && <img src={booking.equipment.image_urls[0]} alt="" className="h-16 w-16 shrink-0 rounded-md object-cover" />}
                <div className="min-w-0">
                  <CardTitle className="break-words leading-snug">{booking.equipment?.name}</CardTitle>
                  <CardDescription>
                    {dateRange(booking.start_date, booking.end_date)} ({booking.total_days} {booking.total_days === 1 ? 'day' : 'days'}){booking.extended_to && `, extended to ${dateText(booking.extended_to)}`}
                  </CardDescription>
                </div>
              </div>
              <Badge className={bookingBadge(booking).color}>{booking.status === 'pending' ? 'New request' : bookingBadge(booking).label}</Badge>
            </div>
          </CardHeader>
          <CardContent className="text-sm space-y-1">
            <p className="flex flex-wrap items-center gap-x-2">
              <span><strong>Renter:</strong> {booking.renter?.name}</span>
              {booking.renter?.review_count > 0
                ? <button type="button" className="underline" onClick={() => setReading(booking)}><Rating value={booking.renter.rating} count={booking.renter.review_count} /></button>
                : <span className="text-muted-foreground">New here, no reviews yet</span>}
            </p>
            <p className="flex flex-wrap gap-2 pb-1">
              {booking.renter?.is_identity_verified && <Badge variant="outline" className="border-emerald-600 text-emerald-700">ID verified</Badge>}
              {booking.paid ? <Badge variant="outline" className="border-emerald-600 text-emerald-700">Payment received</Badge>
                : booking.status === 'pending' && <Badge variant="outline" className="border-emerald-600 text-emerald-700">Card on hold for the full price</Badge>}
              {booking.renter?.member_since && <Badge variant="outline">Member since {monthText(booking.renter.member_since)}</Badge>}
            </p>
            {booking.renter?.phone && <p><strong>Phone:</strong> <a className="underline" href={`tel:${booking.renter.phone}`}>{phoneText(booking.renter.phone)}</a></p>}
            <p><strong>Renter pays:</strong> {money(booking.total_cost)}{booking.refund_amount > 0 && `, refunded ${money(booking.refund_amount)}`}</p>
            <p><strong>You receive:</strong> {money(booking.owner_payout)} after our {money(booking.service_fee)} service fee{payoutNote(booking)}</p>
            {returnText(booking) && <p><strong>Return:</strong> {returnText(booking)}</p>}
            {booking.status === 'active' && booking.renter_returned_on && <p className="text-amber-700">The renter says it is back. If you have it, check it and press &quot;Mark as Returned&quot;. If not, message the renter.</p>}
            {booking.deposit_amount > 0 && <p><strong>Damage limit:</strong> up to {money(booking.deposit_amount)} for approved damage</p>}
            {booking.problem_status === 'open' && <p className="text-amber-700">The renter reported a problem, so your payout is on hold: {booking.problem_note}</p>}
            {booking.renter_review && <p className="flex flex-wrap items-center gap-2"><strong>Your review:</strong> <Stars value={booking.renter_review.rating} /> {booking.renter_review.text}</p>}
            {booking.damage_status && <p><strong>Damage report:</strong> {money(booking.damage_amount)}, {REPORT_STATUS[booking.damage_status]}. {booking.damage_note}</p>}
            {booking.damage_answer && <p className="break-words"><strong>The renter says:</strong> {booking.damage_answer}</p>}
            {booking.late_status && <p><strong>Late return:</strong> {booking.late_days} {booking.late_days === 1 ? 'day' : 'days'}, {money(booking.late_amount)}, {REPORT_STATUS[booking.late_status]}</p>}
            {booking.late_answer && <p className="break-words"><strong>The renter says:</strong> {booking.late_answer}</p>}
            {booking.status === 'active' && booking.can_report_late && !booking.renter_returned_on && <p className="text-amber-700">This was due back on {dateText(booking.due_back)}. If you have it, press &quot;Mark as Returned&quot;. If not, message the renter.</p>}
            {booking.status === 'confirmed' && !hasPhotos(booking, 'pickup') && (
              <div className="mt-3 flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                <Camera className="h-5 w-5 shrink-0" />
                <p>{booking.owner_photo_stage
                  ? 'Press "Add Pickup Photos" before you hand it over. You need them to mark it as picked up, and to claim damage later.'
                  : `From ${dateText(booking.pickup_photos_from)}, you can add photos here and mark it as picked up.`}</p>
              </div>
            )}
            <ConditionPhotos booking={booking} />
          </CardContent>
          <CardFooter className="flex gap-2 flex-wrap">
            {booking.owner_photo_stage && !booking.damage_status && (
              <Button size="sm" variant={booking.owner_photo_stage === 'pickup' && !hasPhotos(booking, 'pickup') ? 'default' : 'outline'} disabled={busy}
                onClick={() => setPhotographing({ booking, stage: booking.owner_photo_stage })}>
                <Camera className="h-4 w-4" />Add {booking.owner_photo_stage === 'pickup' ? 'Pickup' : 'Return'} Photos
              </Button>
            )}
            {(ACTIONS[booking.status] || []).filter((action) => action.status !== 'active' || booking.owner_photo_stage).map((action) => (
              <Button key={action.status} size="sm" variant={action.variant} className={action.className} disabled={busy}
                onClick={() => start(booking, action)}>
                {action.label}
              </Button>
            ))}
            <Button size="sm" variant="outline" onClick={() => onMessage(booking.equipment, booking.renter)}>Message Renter</Button>
            {hasAgreements && booking.status !== 'pending' && <Button size="sm" variant="outline" onClick={() => setSigned(booking)}>Agreements</Button>}
            {booking.can_review_renter && <Button size="sm" onClick={() => setReviewing(booking)}>Review Renter</Button>}
            {['confirmed', 'active'].includes(booking.status) && !booking.late_status && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setExtending(booking)}>Give More Time</Button>
            )}
            {booking.can_report_late && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setReporting({ booking, kind: 'late' })}>Report Late Return</Button>
            )}
            {canReportDamage(booking) && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setReporting({ booking, kind: 'damage' })}>Report Damage</Button>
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
        Accepting a request charges the renter's card. We pay you the day after the return date. Requests expire after 24 hours.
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
      {photographing && (
        <ConditionPhotosDialog {...photographing} role="owner" submit={photographing.action?.label}
          skip={photographing.action && photographing.stage === 'return' ? { label: 'Everything Is Fine, Skip Photos', run: () => update(photographing.booking, photographing.action) } : undefined}
          onClose={() => setPhotographing(null)} onDone={() => (photographing.action ? update(photographing.booking, photographing.action) : finishPhotos())} />
      )}
      {extending && <ExtendDialog booking={extending} onClose={() => setExtending(null)} onSent={() => { setExtending(null); onChange() }} />}
      {reporting && (
        <ReportDialog {...reporting} onClose={() => setReporting(null)} onSent={() => { setReporting(null); onChange() }} />
      )}
    </div>
  )
}

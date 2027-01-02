import { useState } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { bookingsAPI } from '../lib/api'
import { errorText, money } from '../lib/bookings'

/** A renter reports a problem, or an owner reports damage (kind="damage") */
export default function ReportDialog({ booking, kind, onClose, onSent }) {
  const isDamage = kind === 'damage'
  const [note, setNote] = useState('')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await (isDamage ? bookingsAPI.reportDamage(booking.id, { note, amount }) : bookingsAPI.reportProblem(booking.id, { note }))
      onSent()
    } catch (err) {
      setError(errorText(err, 'We could not send your report. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isDamage ? 'Report Damage' : 'Report a Problem'}</DialogTitle>
          <DialogDescription>
            {isDamage
              ? `We review every report before charging the renter. You can ask for up to the ${money(booking.deposit_amount)} damage limit.`
              : 'We hold the owner\'s payout while we look into it, then decide on a refund.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="report_note">What happened?</Label>
            <Textarea id="report_note" required maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {isDamage && (
            <div>
              <Label htmlFor="report_amount">Repair or replacement cost ($)</Label>
              <Input id="report_amount" type="number" required min="1" max={booking.deposit_amount} step="0.01"
                value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
            <Button type="submit" disabled={busy} className="flex-1">{busy ? 'Sending...' : 'Send Report'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

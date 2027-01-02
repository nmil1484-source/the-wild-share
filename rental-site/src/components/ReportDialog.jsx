import { useState } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { bookingsAPI } from '../lib/api'
import { addConditionPhotos } from '../lib/photos'
import { WEAR_RULE, dateText, errorText, money } from '../lib/bookings'
import { PhotoPicker } from './ConditionPhotos'

/** A renter reports a problem, or an owner reports damage (kind="damage") or a late return (kind="late") */
export default function ReportDialog({ booking, kind, onClose, onSent }) {
  const isDamage = kind === 'damage'
  const isLate = kind === 'late'
  const [returnedOn, setReturnedOn] = useState('')
  const [stillOut, setStillOut] = useState(false)
  const [note, setNote] = useState('')
  const [amount, setAmount] = useState('')
  const [files, setFiles] = useState([])
  // Gear that never came back can't be photographed
  const needsPhotos = isDamage && !booking.is_missing && !booking.condition_photos.some(({ stage, by }) => stage === 'return' && by === 'owner')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (needsPhotos && files.length === 0) {
      setError('Add photos that show the damage.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (files.length) await addConditionPhotos(booking.id, 'return', files)
      if (isLate) await bookingsAPI.reportLate(booking.id, { note, returned_on: stillOut ? null : returnedOn })
      else await (isDamage ? bookingsAPI.reportDamage(booking.id, { note, amount }) : bookingsAPI.reportProblem(booking.id, { note }))
      onSent()
    } catch (err) {
      setError(errorText(err, 'We could not send your report. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isLate ? 'Report a Late Return' : isDamage ? 'Report Damage' : 'Report a Problem'}</DialogTitle>
          <DialogDescription>
            {isLate
              ? `It was due back on ${dateText(booking.due_back)}. The late fee is ${money(booking.late_daily_fee)} a day, for up to 3 days. We review every report before charging the renter, and you receive it minus the ${booking.fee_percent}% service fee.`
              : isDamage
              ? `We review every report before charging the renter. You can ask for up to the ${money(booking.deposit_amount)} damage limit.`
              : 'We hold the owner\'s payout while we look into it, then decide on a refund.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {isLate && (
            <div className="space-y-2">
              <Label htmlFor="report_returned">Day it came back</Label>
              <Input id="report_returned" type="date" required={!stillOut} disabled={stillOut} min={booking.due_back}
                value={returnedOn} onChange={(e) => setReturnedOn(e.target.value)} />
              <label className="flex items-center gap-2 text-sm min-h-11 md:min-h-0">
                <input type="checkbox" className="h-4 w-4" checked={stillOut} onChange={(e) => setStillOut(e.target.checked)} />
                It is still not back, 3 days or more after the return date
              </label>
            </div>
          )}
          <div>
            <Label htmlFor="report_note">{isLate ? 'Anything we should know? (optional)' : 'What happened?'}</Label>
            <Textarea id="report_note" required={!isLate} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {isDamage && (
            <>
            <p className="text-xs text-muted-foreground">{WEAR_RULE}</p>
            <PhotoPicker id="damage_photos" label={needsPhotos ? 'Photos of the damage' : 'More photos (optional)'} files={files} onChange={setFiles} />
            <div>
              <Label htmlFor="report_amount">Repair cost, or what it was worth used ($)</Label>
              <Input id="report_amount" type="number" required min="1" max={booking.deposit_amount} step="0.01"
                value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            </>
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

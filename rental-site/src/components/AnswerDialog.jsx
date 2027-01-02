import { useState } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { bookingsAPI } from '../lib/api'
import { addConditionPhotos } from '../lib/photos'
import { WEAR_RULE, errorText, money } from '../lib/bookings'
import { ConditionPhotos, PhotoPicker } from './ConditionPhotos'

/** A renter gives their side of a damage or late report */
export default function AnswerDialog({ booking, kind, onClose, onSent }) {
  const [note, setNote] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (files.length) {
        await addConditionPhotos(booking.id, 'return', files)
        setFiles([]) // so a second try does not add them again
      }
      await bookingsAPI.answerReport(booking.id, kind, note)
      onSent()
    } catch (err) {
      setError(errorText(err, 'We could not send your answer. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Give Your Side</DialogTitle>
          <DialogDescription>
            The owner asks for {money(booking[`${kind}_amount`])}. You have not been charged. We look at both sides before we decide.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-sm break-words"><strong>The owner says:</strong> {booking[`${kind}_note`]}</p>
          {kind === 'damage' && <p className="text-xs text-muted-foreground">{WEAR_RULE}</p>}
          <ConditionPhotos booking={booking} />
          <div>
            <Label htmlFor="answer_note">What happened?</Label>
            <Textarea id="answer_note" required maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <PhotoPicker id="answer_photos" label="Your photos, if you have any" files={files} onChange={setFiles} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">Not Now</Button>
            <Button type="submit" disabled={busy} className="flex-1">{busy ? 'Sending...' : 'Send Answer'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

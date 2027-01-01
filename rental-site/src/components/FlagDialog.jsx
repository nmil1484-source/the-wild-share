import { useState } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { reportsAPI } from '../lib/api'
import { errorText } from '../lib/bookings'

// Keep in step with REASONS in backend/src/models/report.py
const REASONS = [
  ['scam', 'Scam or asking to pay elsewhere'],
  ['unsafe', 'Unsafe or broken gear'],
  ['wrong', 'Wrong or misleading details'],
  ['prohibited', 'Not allowed on the site'],
  ['behavior', 'Rude or threatening behavior'],
  ['other', 'Something else'],
]

/** Report a listing or a person. `target` is { equipment_id } or { user_id }, with a `name`. */
export default function FlagDialog({ target: { name, ...target }, onClose }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [state, setState] = useState('editing') // editing, sending, sent
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setState('sending')
    setError(null)
    try {
      await reportsAPI.create({ ...target, reason, note })
      setState('sent')
    } catch (err) {
      setError(errorText(err, 'We could not send your report. Please try again.'))
      setState('editing')
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{state === 'sent' ? 'Thank You' : `Report ${name}`}</DialogTitle>
          <DialogDescription>
            {state === 'sent' ? 'We got your report and will look into it.' : 'We check every report. We do not tell them who sent it.'}
          </DialogDescription>
        </DialogHeader>
        {state === 'sent' ? <Button onClick={onClose}>Done</Button> : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium mb-2">What is wrong?</legend>
              {REASONS.map(([id, label]) => (
                <label key={id} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="reason" required value={id} checked={reason === id} onChange={() => setReason(id)} className="accent-emerald-600" />
                  {label}
                </label>
              ))}
            </fieldset>
            <div>
              <Label htmlFor="flag_note">Details{reason === 'other' ? '' : ' (optional)'}</Label>
              <Textarea id="flag_note" required={reason === 'other'} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground">If someone is in danger, call 911 first.</p>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-3">
              <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
              <Button type="submit" className="flex-1" disabled={state === 'sending'}>{state === 'sending' ? 'Sending...' : 'Send Report'}</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

import { useState } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { authAPI } from '../lib/api'
import { errorText, phoneText } from '../lib/bookings'

/** An owner's choice: does a renter get their phone number once a booking is accepted? */
export default function PhoneSharing({ user, onSaved }) {
  const [asking, setAsking] = useState(false) // ticked, but there is no number yet
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)
  const [error, setError] = useState(null)

  const save = async (changes) => {
    setSaving(true)
    setMessage(null)
    setError(null)
    try {
      const { data } = await authAPI.updateProfile(changes)
      onSaved(data.user)
      setAsking(false)
      setMessage(data.user.share_phone ? 'Saved. Renters get your number once you accept.' : 'Saved. Renters will not see your number.')
    } catch (err) {
      setError(errorText(err, 'We could not save that. Please try again.'))
    }
    setSaving(false)
  }

  const handleTick = (on) => {
    if (on && !user.phone) setAsking(true)
    else if (!on && !user.share_phone) setAsking(false)
    else save({ share_phone: on })
  }

  return (
    <div className="mb-6 rounded-xl border bg-white p-4 text-sm space-y-2">
      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" disabled={saving}
          checked={user.share_phone || asking} onChange={(e) => handleTick(e.target.checked)} />
        <span>
          <strong>Share my phone number after I accept a booking</strong>
          <span className="block text-muted-foreground">
            {user.phone ? `Only the renter you accepted sees ${phoneText(user.phone)}.` : 'Only the renter you accepted sees it.'} They can always message you here. Your email address stays private.
          </span>
        </span>
      </label>
      {asking && (
        <form className="flex flex-wrap items-end gap-2 pl-7" onSubmit={(e) => { e.preventDefault(); save({ phone, share_phone: true }) }}>
          <div>
            <Label htmlFor="share-phone">Your phone number</Label>
            <Input id="share-phone" type="tel" autoComplete="tel" required maxLength={20} placeholder="(555) 123-4567" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save and Share'}</Button>
        </form>
      )}
      {message && <p role="status" className="pl-7 text-emerald-700">{message}</p>}
      {error && <p role="alert" className="pl-7 text-destructive">{error}</p>}
    </div>
  )
}

import { useState } from 'react'
import { CalendarDays, Flag, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button.jsx'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { equipmentAPI, usersAPI } from '../lib/api'

const SUPPORT = 'support@thewildshare.com'

function Section({ icon: Icon, title, description, children }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl"><Icon className="h-5 w-5 text-emerald-600" />{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  )
}

/** One place to report anything. `onReport` opens the report form for a listing or a person. */
export default function ReportPage({ signedIn, onSignIn, onReport, onView }) {
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    const [, kind, id] = link.match(/\/(listings|people)\/(\d+)/) || []
    if (!kind) {
      setError('That does not look like a listing or a person on The Wild Share. Open their page and copy the address at the top of your browser.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { data } = await (kind === 'listings' ? equipmentAPI.getById(id) : usersAPI.getProfile(id))
      onReport({ [kind === 'listings' ? 'equipment_id' : 'user_id']: Number(id), name: data.name })
    } catch {
      setError('We could not find that page. It may have been removed already.')
    }
    setBusy(false)
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-3xl font-bold mb-2">Report a Problem</h2>
        <p className="text-muted-foreground">A person on our team reads every report. If someone is in danger, call 911 first.</p>
      </div>

      <Section icon={Flag} title="A listing or a person" description="A scam, unsafe gear, something that should not be listed, or bad behavior. We do not tell them who sent it.">
        <p className="text-sm">The quickest way is to open the listing, the person&apos;s page or your conversation with them, and press <strong>Report</strong>. You can also paste the link here.</p>
        {signedIn ? (
          <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-56">
              <Label htmlFor="report_link">Link to the listing or person</Label>
              <Input id="report_link" required placeholder="thewildshare.com/listings/12" value={link} onChange={(e) => setLink(e.target.value)} />
            </div>
            <Button type="submit" disabled={busy}>{busy ? 'Looking...' : 'Continue'}</Button>
          </form>
        ) : <Button onClick={onSignIn}>Sign In to Report</Button>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </Section>

      <Section icon={CalendarDays} title="Something about a rental" description="Report it the same day if you can. We hold the money while we look into it.">
        <ul className="space-y-3 text-sm">
          <li className="flex flex-wrap items-center justify-between gap-2">
            <span><strong>You rented it:</strong> it was broken, missing or not as described.</span>
            <Button size="sm" variant="outline" onClick={() => onView('bookings')}>Open My Bookings</Button>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2">
            <span><strong>You own it:</strong> it came back damaged, or not at all.</span>
            <Button size="sm" variant="outline" onClick={() => onView('equipment')}>Open My Equipment</Button>
          </li>
        </ul>
      </Section>

      <Section icon={Mail} title="The website, or anything else" description="Tell us what you were doing and what went wrong. A screenshot helps.">
        <Button asChild variant="outline"><a href={`mailto:${SUPPORT}?subject=${encodeURIComponent('Problem with The Wild Share')}`}>Email {SUPPORT}</a></Button>
      </Section>
    </div>
  )
}

import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { allTicked, answerTo } from '../lib/agreements'
import { agreementsAPI } from '../lib/api'
import { errorText } from '../lib/bookings'

const withBold = (text) => text.split(/\*\*(.+?)\*\*/).map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part))

/** Shows `## headings`, `- lists` and `**bold**`, the only marks the agreement files use */
export function DocumentText({ text, className = '' }) {
  return (
    <div className={`space-y-3 text-base leading-relaxed text-foreground ${className}`}>
      {text.split(/\n\s*\n/).map((block, index) => {
        const lines = block.split('\n')
        const heading = lines[0].startsWith('## ') ? lines.shift().slice(3) : null
        const isList = lines.length > 0 && lines.every((line) => line.startsWith('- '))
        return (
          <div key={index} className="space-y-1">
            {heading && <h3 className="text-lg font-semibold pt-2">{withBold(heading)}</h3>}
            {isList
              ? <ul className="list-disc pl-5 space-y-1">{lines.map((line, i) => <li key={i}>{withBold(line.slice(2))}</li>)}</ul>
              : lines.map((line, i) => <p key={i}>{withBold(line)}</p>)}
          </div>
        )
      })}
    </div>
  )
}

/** The boxes to tick. None is ticked for the person. */
export function AgreementChecks({ document, checks, onChange }) {
  const id = useId()
  return document.checks.map((text, index) => (
    <div key={text} className="flex items-start gap-3">
      <input id={`${id}-${index}`} type="checkbox" required className="mt-1 h-5 w-5 shrink-0 accent-emerald-600" checked={Boolean(checks[index])}
        onChange={(e) => onChange({ ...checks, [index]: e.target.checked })} />
      <label htmlFor={`${id}-${index}`} className="text-base">{text}</label>
    </div>
  ))
}

/** One document on its own screen. `onAgree` gets the answer to send and may throw. */
export function AgreementForm({ document, button = 'Agree and Continue', onAgree, onClose }) {
  const [checks, setChecks] = useState({})
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const nameId = useId()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onAgree(answerTo(document, checks, name))
    } catch (err) {
      setError(errorText(err, 'We could not save your agreement. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div tabIndex={0} role="region" aria-label={document.title} className="max-h-[45vh] overflow-y-auto rounded-lg border bg-white p-4">
        <DocumentText text={document.body} />
      </div>
      <AgreementChecks document={document} checks={checks} onChange={setChecks} />
      {document.sign && (
        <div>
          <Label htmlFor={nameId}>Type your full legal name to sign</Label>
          <Input id={nameId} required minLength={2} maxLength={200} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-3">
        {onClose && <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={onClose}>Not Now</Button>}
        <Button type="submit" className="flex-1" disabled={busy || !allTicked(document, checks) || (document.sign && name.trim().length < 2)}>
          {busy ? 'Saving...' : button}
        </Button>
      </div>
    </form>
  )
}

/** Goes through everything the person still has to accept for a booking, then shows `children` */
export function BookingAgreements({ booking, onClose, children }) {
  const [needed, setNeeded] = useState(null)
  const [step, setStep] = useState(0)
  const [error, setError] = useState(null)

  useEffect(() => {
    let active = true
    agreementsAPI.getForBooking(booking.id)
      .then(({ data }) => { if (active) setNeeded(data.needed) })
      .catch((err) => { if (active) setError(errorText(err, 'We could not open the agreements. Please try again.')) })
    return () => { active = false }
  }, [booking.id])

  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>
  if (!needed) return <p className="text-sm text-muted-foreground py-6 text-center">Loading...</p>
  const document = needed[step]
  if (!document) return children
  return (
    <div className="space-y-3">
      <h3 className="text-lg font-semibold">{document.title}{needed.length > 1 && <span className="font-normal text-muted-foreground"> ({step + 1} of {needed.length})</span>}</h3>
      <AgreementForm key={document.kind} document={document} onClose={onClose}
        onAgree={async (answer) => { await agreementsAPI.acceptForBooking(booking.id, document.kind, answer); setStep(step + 1) }} />
    </div>
  )
}

/** What was accepted for a booking, and the link other adults use to sign */
export function SignedAgreementsDialog({ booking, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    agreementsAPI.getForBooking(booking.id).then((response) => setData(response.data))
      .catch((err) => setError(errorText(err, 'We could not open the agreements. Please try again.')))
  }, [booking.id])

  const link = data?.guest_token && `${window.location.origin}/sign/${data.guest_token}`
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Agreements</DialogTitle>
          <DialogDescription>{booking.equipment?.name}, {booking.start_date} to {booking.end_date}</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {link && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-sm text-emerald-900">
            <p className="font-semibold">Will another adult use this gear?</p>
            <p>Send them this link. They need to sign before using it.</p>
            <div className="flex gap-2">
              <Input readOnly aria-label="Link to sign" value={link} className="bg-white" onFocus={(e) => e.target.select()} />
              <Button type="button" size="sm" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy'}</Button>
            </div>
          </div>
        )}
        {data?.accepted.length === 0 && <p className="text-sm text-muted-foreground">Nothing to show yet.</p>}
        {data?.accepted.map((one) => (
          <details key={one.id} className="rounded-lg border p-4">
            <summary className="cursor-pointer font-medium">{one.title}<span className="block text-sm font-normal text-muted-foreground">{one.signer_name}, {new Date(`${one.created_at}Z`).toLocaleString()}</span></summary>
            <p className="mt-3 whitespace-pre-wrap text-sm">{one.text}</p>
          </details>
        ))}
      </DialogContent>
    </Dialog>
  )
}

/** The page behind that link. No account needed. */
export function GuestSignPage({ token }) {
  const [document, setDocument] = useState(null)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)

  useEffect(() => {
    agreementsAPI.getGuestRelease(token).then(({ data }) => setDocument(data))
      .catch((err) => setError(errorText(err, 'We could not open this page. Please try again.')))
  }, [token])

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <h2 className="text-3xl font-bold">{document?.title || 'Sign before you use the gear'}</h2>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {done && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">Thank you. Your signature is saved, and the renter can see it.</p>}
      {document && !done && (
        <AgreementForm document={document} button="Sign" onAgree={async (answer) => { await agreementsAPI.signAsGuest(token, answer); setDone(true) }} />
      )}
    </div>
  )
}

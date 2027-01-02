import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { payoutsAPI } from '../lib/api'

const CHECKS = 8

export default function OwnerPayouts() {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const [checksLeft, setChecksLeft] = useState(CHECKS)

  useEffect(() => {
    payoutsAPI.getStatus()
      .then(({ data }) => setStatus(data))
      .catch(() => setError('We could not check your payout setup. Please refresh the page.'))
  }, [])

  // Stripe needs a few seconds after sign-up before it says yes, so ask again for a while
  const waiting = Boolean(status?.has_account && !status.onboarding_complete && checksLeft > 0)
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => {
      payoutsAPI.getStatus()
        .then(({ data }) => setStatus(data))
        .catch(() => {})
        .finally(() => setChecksLeft((left) => left - 1))
    }, 4000)
    return () => clearTimeout(timer)
  }, [waiting, checksLeft])

  const openStripe = async (request, field) => {
    setBusy(true)
    setError(null)
    try {
      const { data } = await request()
      window.location.href = data[field]
    } catch (err) {
      setError(err.response?.data?.error || 'We could not open Stripe. Please try again.')
      setBusy(false)
    }
  }

  if (!status && !error) return null

  const ready = status?.onboarding_complete
  const started = status?.has_account && !ready

  if (ready) {
    return (
      <div className="mb-8 rounded-xl border bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
        <p><strong>Payouts are set up.</strong> <span className="text-muted-foreground">We pay you through Stripe the day after each return date.</span></p>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => openStripe(payoutsAPI.openDashboard, 'dashboard_url')}>View Payouts on Stripe</Button>
        {error && <p role="alert" className="w-full text-destructive">{error}</p>}
      </div>
    )
  }

  return (
    <Card className="mb-8 border-amber-500 bg-amber-50">
      <CardHeader>
        <CardTitle>Set up payouts to accept bookings</CardTitle>
        <CardDescription>
          {started && waiting && 'Checking with Stripe. This usually takes a few seconds after you finish the sign-up.'}
          {started && !waiting && 'Stripe needs more details from you, or is still checking the ones you sent. Renters cannot book your equipment until this is done.'}
          {!started && 'Connect your bank account through Stripe. Renters cannot book your equipment until this is done.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Button disabled={busy} onClick={() => openStripe(payoutsAPI.startSetup, 'onboarding_url')}>
          {busy ? 'Opening Stripe...' : status?.has_account ? 'Continue Setup' : 'Connect Bank Account'}
        </Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  )
}

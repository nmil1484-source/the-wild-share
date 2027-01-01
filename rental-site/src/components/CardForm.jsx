import { useState, useEffect } from 'react'
import { loadStripe } from '@stripe/stripe-js'
import { CardElement, Elements, useElements, useStripe } from '@stripe/react-stripe-js'
import { Button } from '@/components/ui/button.jsx'
import { bookingsAPI } from '../lib/api'
import { errorText, money } from '../lib/bookings'

function CardFields({ booking, clientSecret, onHeld, onClose }) {
  const stripe = useStripe()
  const elements = useElements()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!stripe || !elements) return
    setBusy(true)
    setError(null)
    const result = await stripe.confirmCardPayment(clientSecret, {
      payment_method: { card: elements.getElement(CardElement) },
    })
    if (result.error) {
      setError(result.error.message)
      setBusy(false)
      return
    }
    onHeld()
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <p className="text-sm font-medium mb-2">Card details</p>
        <div className="border rounded-md p-3 bg-white">
          <CardElement options={{ style: { base: { fontSize: '16px' } } }} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Your bank holds {money(booking.total_cost)} now. You are charged only if the owner accepts.
        {booking.deposit_amount > 0 && ` By continuing, you let The Wild Share save this card and charge up to ${money(booking.deposit_amount)} for damage we have reviewed and approved.`}
        {' '}Stripe processes your card, and we never see the number.
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-3">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose} className="flex-1">Not Now</Button>
        <Button type="submit" disabled={!stripe || busy} className="flex-1">{busy ? 'Checking card...' : 'Send Request'}</Button>
      </div>
    </form>
  )
}

/** Holds the rental price on the renter's card. Opening it again resumes the same payment. */
export default function CardForm({ booking, onSent, onClose }) {
  const [payment, setPayment] = useState(null)
  const [stripePromise, setStripePromise] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let active = true
    bookingsAPI.pay(booking.id)
      .then(({ data }) => {
        if (!active) return
        if (!data.client_secret) {
          onSent()
          return
        }
        setStripePromise(loadStripe(data.publishable_key || import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY))
        setPayment(data)
      })
      .catch((err) => { if (active) setError(errorText(err, 'We could not open the card form. Please try again.')) })
    return () => { active = false }
    // Only a different booking should start a different payment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking.id])

  const handleHeld = async () => {
    try {
      const { data } = await bookingsAPI.pay(booking.id)
      if (data.client_secret) throw new Error('not held')
      onSent()
    } catch (err) {
      setError(errorText(err, 'Your card is on hold, but we could not send the request. Open My Bookings and press "Add Card" to finish. You will not be charged twice.'))
    }
  }

  if (error) {
    return (
      <div className="space-y-4">
        <p role="alert" className="text-sm text-destructive">{error}</p>
        <Button variant="outline" onClick={onClose} className="w-full">Close</Button>
      </div>
    )
  }
  if (!payment) return <p className="text-sm text-muted-foreground py-6 text-center">Opening secure card form...</p>

  return (
    <Elements stripe={stripePromise}>
      <CardFields booking={booking} clientSecret={payment.client_secret} onHeld={handleHeld} onClose={onClose} />
    </Elements>
  )
}

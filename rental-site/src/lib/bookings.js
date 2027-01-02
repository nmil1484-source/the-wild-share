import { useState, useEffect } from 'react'
import { format, parseISO } from 'date-fns'
import { bookingsAPI } from './api'

export const money = (amount) => `$${Number(amount).toFixed(2)}`

// Dates arrive as 2027-01-04
export const dateText = (day) => format(parseISO(day), 'MMM d, yyyy')
export const dateRange = (start, end) => `${dateText(start)} to ${dateText(end)}`

export const BOOKING_STATUS = {
  unpaid: { label: 'Card needed', color: 'bg-amber-600' },
  pending: { label: 'Waiting for owner', color: 'bg-yellow-600' },
  confirmed: { label: 'Accepted and paid', color: 'bg-emerald-600' },
  active: { label: 'Picked up', color: 'bg-blue-600' },
  completed: { label: 'Returned', color: 'bg-green-600' },
  declined: { label: 'Declined', color: 'bg-slate-500' },
  cancelled: { label: 'Cancelled', color: 'bg-red-600' },
  expired: { label: 'Expired', color: 'bg-slate-500' },
}

export const contactLine = (person) => [person.email, person.phone].filter(Boolean).join(', ')

// Keep in step with refund_due() in backend/src/rental_payments.py
export const CANCELLATION_RULES = [
  ['2 or more days before pickup', 'Full refund'],
  ['The day before pickup', '50% refund'],
  ['On the pickup day or later', 'No refund'],
]

export const errorText = (err, fallback) => err.response?.data?.error || fallback

// The server's fee setting, so a change there shows up everywhere. Null until it loads.
export function useRentalFee() {
  const [fee, setFee] = useState(null)
  useEffect(() => {
    bookingsAPI.getRentalFee().then(({ data }) => setFee(data.fee_percent)).catch(() => {})
  }, [])
  return fee
}

export const feeText = (fee) => (fee === null ? 'our small service fee' : `our ${fee}% service fee`)

// Same rule as LATE_FEE_RATE and LATE_DAYS_MAX on the server
export const lateFeeText = (fee) =>
  `If the item comes back after the return date, the late fee is ${money(fee)} for each day, for up to 3 days. Owners can agree to a later date. We check every late report before charging it.`

// What a damage report can and can't be for
export const WEAR_RULE = 'Normal wear is free: light scratches, scuffs, fading, dirt that washes off, and worn tread or grip. '
  + 'Damage means cracks, tears, bends, missing parts, or something that no longer works. '
  + 'The most you can claim is the repair cost, or what the item was worth used, never the price of a new one.'

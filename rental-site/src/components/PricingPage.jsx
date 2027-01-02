import { useState } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { feeFor, feeText, money, useBoostsOn, useRentalFee } from '../lib/bookings'

const BOOSTS = [
  ['boost_7_days', 'Boost 7 Days', 2.99, 'Top of search results for 7 days'],
  ['boost_30_days', 'Boost 30 Days', 9.99, 'Top of search results for 30 days'],
  ['homepage_featured', 'Homepage Featured', 19.99, 'First on the home page for 7 days'],
]

const questions = (fee) => [
  ['What if the renter cancels at the last minute?',
    'If they cancel the day before pickup, they get half back. On the pickup day or later, they get nothing back. You are paid from what we keep, minus the service fee.'],
  ['What if my gear comes back damaged?',
    'Report it within 14 days of the return date, with photos. The renter gets 2 days to give their side. We compare the photos from before and after, and charge the renter\'s card for what we approve, up to the damage limit you set.'],
  ['What if the renter\'s card is declined for damage?',
    'We can try the card again, and we keep the photos and the record of the rental. But we are not an insurer and do not pay for damage ourselves, so you may have to claim the money from the renter directly. To lower the risk, we refuse prepaid cards, and check the ID of anyone who rents gear with a damage limit over $500.'],
  ['What does the service fee pay for?',
    `Card processing, payouts, support and running the site. It is ${feeText(fee)}, and you only pay it when an item rents.`],
  ['Do I owe tax on what I earn?',
    'Rental income is usually taxable, so keep a record of it. Ask a tax professional about your own case.'],
  ['How do reviews work?',
    'Only people who rented through the site can leave one, and both sides can review each other.'],
]

function Example({ fee }) {
  const [price, setPrice] = useState('50')
  const [days, setDays] = useState('2')
  const total = Math.max(0, Number(price) || 0) * Math.max(0, Math.floor(Number(days)) || 0)
  const ours = fee ? feeFor(total, fee) : 0
  return (
    <Card>
      <CardHeader><CardTitle className="text-xl">If you own gear</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="example_price">Price per day ($)</Label>
            <Input id="example_price" type="number" inputMode="decimal" min="1" value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="example_days">Days rented</Label>
            <Input id="example_days" type="number" inputMode="numeric" min="1" value={days} onChange={(e) => setDays(e.target.value)} />
          </div>
        </div>
        <dl className="space-y-1" aria-live="polite">
          <div className="flex justify-between"><dt>Renter pays</dt><dd>{money(total)}</dd></div>
          <div className="flex justify-between text-muted-foreground"><dt>Service fee</dt><dd>{fee === null ? '...' : `-${money(ours)}`}</dd></div>
          <div className="flex justify-between border-t pt-2 text-xl font-bold text-emerald-700"><dt>You keep</dt><dd>{fee === null ? '...' : money(total - ours)}</dd></div>
        </dl>
        <p className="text-sm text-muted-foreground">{fee && `The fee is ${fee.percent}% of the rental${fee.minimum > 0 ? `, and at least $${fee.minimum}` : ''}. `}We send your money the day after the return date.</p>
      </CardContent>
    </Card>
  )
}

export default function PricingPage({ onBoostClick, onBrowse, onList }) {
  const fee = useRentalFee()
  const boostsOn = useBoostsOn()
  return (
    <div className="mx-auto max-w-5xl space-y-12">
      <div className="text-center">
        <h1 className="text-3xl md:text-4xl font-bold">Free to list. {fee === null ? 'A small fee' : `${fee.percent}%`} when it rents.</h1>
        <p className="mt-3 text-lg text-muted-foreground">Renters pay the listed price and nothing on top.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button size="lg" className="bg-emerald-600 hover:bg-emerald-700" onClick={onList}>List Your Gear</Button>
          <Button size="lg" variant="outline" onClick={onBrowse}>Browse Gear</Button>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Example fee={fee} />
        <Card>
          <CardHeader><CardTitle className="text-xl">If you rent gear</CardTitle></CardHeader>
          <CardContent>
            <ul className="list-disc space-y-3 pl-5">
              <li>You pay the price on the listing. We add no fees.</li>
              <li>You are charged only if the owner accepts.</li>
              <li>No deposit to pay. We save your card, and charge it later only for damage or a late return that we have reviewed and approved.</li>
              <li>Each listing shows the late fee and the most you can be charged for damage.</li>
              <li>Cancel free until 2 days before pickup.</li>
            </ul>
          </CardContent>
        </Card>
      </div>

      {boostsOn && (
        <section>
          <h2 className="text-2xl font-bold">Boosts</h2>
          <p className="mt-1 mb-4 text-muted-foreground">Optional, paid once, and always labeled Promoted. Boosted listings come first. If several are boosted, the newest listing is on top.</p>
          <ul className="divide-y rounded-xl border bg-white">
            {BOOSTS.map(([id, name, price, text]) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div><p className="font-semibold">{name}, {money(price)}</p><p className="text-sm text-muted-foreground">{text}</p></div>
                <Button size="sm" variant="outline" onClick={() => onBoostClick(id)}>Boost a Listing</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-2xl font-bold mb-4">What owners ask</h2>
        <dl className="grid gap-x-8 gap-y-6 md:grid-cols-2">
          {questions(fee).map(([question, answer]) => (
            <div key={question}><dt className="font-semibold">{question}</dt><dd className="mt-1 text-muted-foreground">{answer}</dd></div>
          ))}
        </dl>
      </section>
    </div>
  )
}

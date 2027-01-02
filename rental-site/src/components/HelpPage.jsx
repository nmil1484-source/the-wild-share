import { useState } from 'react'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion.jsx'
import { Input } from '@/components/ui/input.jsx'
import { CANCELLATION_RULES, feeText, WEAR_RULE } from '../lib/bookings'

const SUPPORT = 'support@thewildshare.com'

// Each answer is a list of paragraphs. Keep the facts in step with rental_payments.py and verification.py.
const topics = (fee) => [
  ['Renting gear', [
    ['How do I rent something?', [
      'Search for what you need, and pick your pickup and return dates on the listing\'s calendar. You see the full price before you send anything.',
      'Add a card and send your request. The owner has 24 hours to answer. Once they accept, you get the pickup address.',
    ]],
    ['How do I find gear near me?', [
      'On Browse, type a city or ZIP code, or press the button beside it to use your location. We include places within 25 miles, and you can change that. Press "Map" to see prices on a map.',
      'The map shows the town an item is in. You get the exact address once the owner accepts.',
    ]],
    ['When am I charged?', [
      'Your card is put on hold when you send a request, and charged only if the owner accepts. If they decline or do not answer, the hold is released. Your bank may take a few days to show it.',
    ]],
    ['Can I cancel?', [
      'You can cancel a request the owner has not answered at any time, and you are not charged. After they accept, it depends on when you cancel:',
      ...CANCELLATION_RULES.map(([when, refund]) => `${when}: ${refund.toLowerCase()}.`),
      'If the owner cancels, you get all your money back.',
    ]],
    ['What if the gear is broken or not as described?', [
      'Tell us the same day. Open My Bookings and press "Report a Problem". We hold the owner\'s money while we look into it, then decide on a refund. We pay the owner the day after the rental ends, so do not wait.',
    ]],
    ['What if I bring it back late?', [
      'You have until the end of the return day. After that, the late fee is one and a half times the daily price for each day, for up to 3 days. You see the amount before you send a request.',
      'The owner has to report it, and we check each report before charging your card. After 3 days, unless the owner agreed to a later date, the gear counts as not returned, and your card can also be charged up to the damage limit.',
    ]],
    ['Why can\'t I rent a more expensive item?', [
      'New renters can rent items up to $100 a day. The limit goes up as you complete rentals, and goes away once you verify your identity on your profile.',
      'Gear with a damage limit over $500 always needs an identity check. We don\'t take prepaid cards.',
    ]],
    ['What if the owner says I damaged something?', [
      'You are not charged when they report it. We email you, and you have 2 days to press "Answer Damage Report" under My Bookings, give your side and add photos. We compare the photos from before and after, then decide.',
      WEAR_RULE,
      'Add your own photos at pickup and again at return. They are the best protection you have.',
    ]],
    ['What if I need it for longer?', [
      'Message the owner before your return date, so you do not pay a late fee. The owner can press "Give More Time" on the booking, which moves your return date at no charge.',
      'To pay for the extra days, send a new request for them instead. The owner still marks the first rental as returned, so it does not count as late.',
    ]],
  ]],
  ['Renting out your gear', [
    ['How do I list something?', [
      'Open My Equipment and press "List New Equipment". Add photos, a description, a price and your city. The listing shows up in Browse right away.',
      'People can book it once you connect a bank account through Stripe, which you also do under My Equipment.',
    ]],
    ['What can\'t I list?', [
      'Motor vehicles, such as cars, trucks, motorcycles, dirt bikes, ATVs, snowmobiles, jet skis, motorboats and RVs. Household appliances, such as washers, refrigerators and ovens.',
      'Weapons, such as guns, ammunition, bows and crossbows. Gear that someone\'s life depends on, such as climbing ropes and harnesses, scuba gear, avalanche beacons, paragliders and child car seats.',
      'Gear that goes with them is fine, such as a bike rack or a roof tent. So are camping versions, such as a camp stove or a 12-volt fridge, and electric bicycles.',
      'If you see something that should not be here, press "Report" on the listing. We remove listings that break this rule.',
    ]],
    ['What does it cost?', [
      `Listing is free. When an item rents, ${feeText(fee)} comes out of your payout. The renter pays nothing on top of your price.`,
    ]],
    ['Will I be reminded about a pickup?', [
      'Yes. We email you and the renter the day before pickup, and again before the gear is due back.',
    ]],
    ['When do I get paid?', [
      'We charge the renter when you accept, and send your money to your Stripe account the day after the return date. Waiting until then gives the renter time to tell us if something was wrong.',
      'If the gear comes back early and you both confirm it, we pay you the day after that. A late return does not delay your payout. If the renter reports a problem, we hold the payout for that rental only.',
      'Stripe then pays it into your bank account, which usually takes about 2 business days. Your first payout can take 1 to 2 weeks while Stripe sets you up.',
      'If the renter reports a problem before you are paid, we hold the money until we have looked into it. If a renter cancels late and you keep part of the price, it arrives on the same schedule.',
    ]],
    ['How do I keep days free for myself?', [
      'Open the listing from My Equipment, choose the days on its calendar and press "Block Days". To stop all new requests for a while, pause the listing.',
    ]],
    ['What if my gear comes back late, or not at all?', [
      'We email you and the renter the day after it was due. Message the renter first. When it is back, press "Report Late Return" on the booking within 14 days of the return date. If we approve it, the renter pays one and a half times your daily price for each late day, for up to 3 days, and you receive it minus the service fee.',
      'If it is still missing after 3 days, report it as late and press "Report Damage" too, to claim up to your damage limit. If you think it was stolen, tell the police as well.',
    ]],
    ['What if my gear comes back damaged?', [
      'Press "Report Damage" on the booking within 14 days of the return date, and add photos of the damage. The renter has 2 days to give their side, and we compare the photos from before and after. If we approve it, we charge the renter\'s card, up to the damage limit you set.',
      WEAR_RULE,
    ]],
    ['Why do I have to take photos?', [
      'They protect you. You add photos of the gear before it leaves, or you cannot mark it as picked up. Add photos again when it comes back. Without both, you cannot claim damage.',
      'Each photo is stamped with the time. You and the renter both see it, and nobody can change or delete it.',
    ]],
    ['How should I choose a damage limit?', [
      'It is the most a renter can be charged if your item is damaged, lost or not returned. Think of what it would cost to repair or replace. Renters do not pay it up front. If you set it to 0, you cannot claim damage through the site.',
    ]],
  ]],
  ['Staying safe', [
    ['How do I avoid scams?', [
      'Pay only on The Wild Share. If someone asks for cash, a gift card or a payment app, do not pay, and report them. We cannot protect money sent outside the site.',
    ]],
    ['Who sees my phone number and email address?', [
      'Nobody gets your email address from us. Message each other here, and we email you when there is something new.',
      'Once a booking is accepted and paid, the owner sees the renter\'s phone number. Owners choose under My Equipment whether renters see theirs. Until then, we hide phone numbers and email addresses in messages.',
    ]],
    ['How do I report a listing or a person?', [
      'Press "Report" on the listing, the person\'s page or your conversation with them. We check every report and do not tell them who sent it.',
    ]],
    ['Is insurance included?', [
      'No. We do not insure gear or people. The rental terms and the damage limit say who owes what, but they are not insurance and do not promise that a loss will be paid.',
      'Renters and owners should each ask their own insurer what is covered. A home policy may not cover gear you rent out.',
    ]],
    ['What should I check at pickup?', [
      'Look the gear over together, try anything with brakes, straps or a motor, and add photos to the booking under My Bookings. Ask the owner to show you how it works. If something looks unsafe, do not use it, and report the problem.',
    ]],
  ]],
  ['Your account', [
    ['Who can leave reviews?', [
      'Both sides of a rental that was paid on the site, once it is over. That way every review is from a real rental.',
      'Renters review the gear and the owner, and everyone can read it. Owners review the renter. The renter can read it, and so can owners they send a request to.',
    ]],
    ['I forgot my password', [
      'Press "Sign In", then "Forgot password?". We email you a link that works for 15 minutes. Check your spam folder if you don\'t see it.',
    ]],
    ['How do I close my account?', [
      'Open your profile and press "Delete My Account". Finish or cancel open bookings first. We remove your personal details and listings. Records of payments and agreements stay, and so do your reviews and messages, without your name on them.',
    ]],
    ['Is my card safe?', [
      'Card payments go through Stripe. We never see or store your full card number.',
    ]],
  ]],
]

export default function HelpPage({ fee, onReport }) {
  const [search, setSearch] = useState('')
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = topics(fee)
    .map(([title, questions]) => [title, questions.filter(([question, answer]) => {
      const text = `${question} ${answer.join(' ')}`.toLowerCase()
      return words.every((word) => text.includes(word))
    })])
    .filter(([, questions]) => questions.length > 0)

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div className="space-y-4">
        <h2 className="text-3xl font-bold">How can we help?</h2>
        <Input type="search" aria-label="Search help" placeholder="Search help, for example refund or damage" className="bg-white h-12" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {shown.map(([title, questions]) => (
        <section key={title}>
          <h3 className="text-xl font-semibold mb-2">{title}</h3>
          <Accordion type="multiple" className="rounded-xl border bg-white px-4">
            {questions.map(([question, answer]) => (
              <AccordionItem key={question} value={question}>
                <AccordionTrigger className="text-base">{question}</AccordionTrigger>
                <AccordionContent className="space-y-2 text-base text-muted-foreground">
                  {answer.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      ))}
      {shown.length === 0 && <p className="text-muted-foreground">Nothing matches. Try another word, or write to us.</p>}
      <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
        Still stuck? Email <a className="underline font-medium" href={`mailto:${SUPPORT}`}>{SUPPORT}</a>. If it is about a rental, tell us the item and dates. To report a listing, a person or a rental, go to <button type="button" className="underline font-medium" onClick={onReport}>Report a Problem</button>.
      </p>
    </div>
  )
}

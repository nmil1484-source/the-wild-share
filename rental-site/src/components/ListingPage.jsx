import { useState, useEffect, useCallback, useRef } from 'react'
import { format, isValid, parseISO } from 'date-fns'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Calendar } from '@/components/ui/calendar.jsx'
import { Card, CardContent } from '@/components/ui/card.jsx'
import { Check, ChevronLeft, Flag, Shield, Share2, User } from 'lucide-react'
import PhotoGallery from './PhotoGallery'
import { PriceSummary } from './BookingRequestDialog'
import Reviews from './Reviews'
import SaveButton from './SaveButton'
import { Rating } from './Stars'
import EquipmentCard from './EquipmentCard'
import RentalTermsNote from './RentalTermsNote'
import { tell } from '../lib/popups'
import { bookingsAPI, equipmentAPI, reviewsAPI, usersAPI } from '../lib/api'
import { CANCELLATION_RULES, errorText, lateFeeText, money } from '../lib/bookings'
import { categoryName, CONDITIONS } from '../lib/categories'
import { listingPath, openHere, profilePath } from '../lib/navigation'

const iso = (day) => format(day, 'yyyy-MM-dd')
const nice = (day) => format(day, 'MMM d, yyyy')

/** What the chosen dates cost, and whether they are free */
function useEstimate(itemId, from, to) {
  const [result, setResult] = useState({})
  const start = from && iso(from)
  const end = to && iso(to)
  useEffect(() => {
    setResult({})
    if (!start || !end || start === end) return
    let active = true
    bookingsAPI.getEstimate(itemId, start, end)
      .then(({ data }) => { if (active) setResult({ estimate: data }) })
      .catch((err) => { if (active) setResult({ error: errorText(err, 'We could not work out the price. Please try again.') }) })
    return () => { active = false }
  }, [itemId, start, end])
  return result
}

/** Dates carried over from a search */
function datesFromAddress() {
  const params = new URLSearchParams(window.location.search)
  const [from, to] = [params.get('start'), params.get('end')].map((day) => parseISO(day || ''))
  return isValid(from) && isValid(to) && from < to ? { from, to } : undefined
}

function BookingBox({ item, blockedDates, signedIn, onRequest, onMessage }) {
  const [range, setRange] = useState(datesFromAddress)
  const { estimate, error } = useEstimate(item.id, range?.from, range?.to)
  const ready = range?.from && range?.to && iso(range.from) !== iso(range.to)

  return (
    <div className="space-y-4">
      {item.can_book ? (
        <>
          <p className="text-sm" aria-live="polite">
            {ready
              ? <><strong>{nice(range.from)}</strong> to <strong>{nice(range.to)}</strong></>
              : range?.from ? 'Now choose your return date' : 'Choose your pickup date'}
          </p>
          <Calendar
            mode="range"
            min={1}
            defaultMonth={range?.from}
            selected={range}
            onSelect={setRange}
            excludeDisabled
            disabled={[{ before: new Date() }, ...blockedDates.map(parseISO)]}
          />
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-emerald-600" />Your dates</span>
            <span><span className="line-through">12</span> Not available</span>
          </div>
          {range?.from && <button className="text-sm underline" onClick={() => setRange(undefined)}>Clear dates</button>}
          {estimate && <PriceSummary price={estimate} />}
          {estimate && !estimate.available && <p role="alert" className="text-sm text-destructive">This item is not available for some of these dates.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button
            className="w-full bg-emerald-600 hover:bg-emerald-700"
            disabled={signedIn && !estimate?.available}
            onClick={() => onRequest(item, ready ? { start: iso(range.from), end: iso(range.to) } : null)}
          >
            {signedIn ? 'Request to Book' : 'Sign In to Book'}
          </Button>
          <p className="text-center text-xs text-muted-foreground">You are charged only if the owner accepts.</p>
        </>
      ) : (
        <p className="text-sm bg-amber-50 border border-amber-200 rounded-lg p-3">
          This item can&apos;t be booked yet. You can message the owner to ask when it will be ready.
        </p>
      )}
      <Button variant="outline" className="w-full" onClick={() => onMessage(item, item.owner)}>Message Owner</Button>
    </div>
  )
}

/** The owner's own calendar: pick days, then block them or open them again */
function OwnerCalendar({ item, dates, onChange, onManage }) {
  const [range, setRange] = useState()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(null)
  const own = new Set(dates.blocked_by_owner)

  const save = async (blocked) => {
    setSaving(true)
    setError(null)
    setSaved(null)
    try {
      const { data } = await equipmentAPI.setBlockedDates(item.id, iso(range.from), iso(range.to || range.from), blocked)
      onChange(data)
      setRange(undefined)
      setSaved(blocked ? 'Saved. Renters cannot book those days.' : 'Saved. Renters can book those days again.')
    } catch (err) {
      setError(errorText(err, 'We could not save these dates. Please try again.'))
    }
    setSaving(false)
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold">Your calendar</h3>
        <p className="text-sm text-muted-foreground">Choose a day, or a first and last day, then block the days you need the item yourself. Changes save right away.</p>
      </div>
      <Calendar
        mode="range"
        selected={range}
        onSelect={setRange}
        disabled={{ before: new Date() }}
        modifiers={{ blocked: dates.blocked_by_owner.map(parseISO), booked: dates.blocked_dates.filter((day) => !own.has(day)).map(parseISO) }}
        modifiersClassNames={{ blocked: '[&>button]:bg-slate-300 [&>button]:text-slate-900 [&>button]:line-through', booked: '[&>button]:bg-amber-200 [&>button]:text-amber-950' }}
      />
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-slate-300" />Blocked by you</span>
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-amber-200" />Booked</span>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button className="flex-1" disabled={saving || !range?.from} onClick={() => save(true)}>Block Days</Button>
        <Button className="flex-1" variant="outline" disabled={saving || !range?.from} onClick={() => save(false)}>Open Days</Button>
      </div>
      {saved && <p role="status" className="text-sm font-medium text-emerald-700">{saved}</p>}
      <Button variant="link" className="w-full" onClick={onManage}>Back to My Equipment</Button>
      {!item.can_book && (
        <p className="text-sm bg-amber-50 border border-amber-200 rounded-lg p-3">
          People can&apos;t book this yet. Connect your bank account under My Equipment so you can be paid.
        </p>
      )}
    </div>
  )
}

function OwnerCard({ owner, onOpen }) {
  return (
    <div className="flex gap-4">
      {owner.profile_image_url ? (
        <img src={owner.profile_image_url} alt="" className="h-14 w-14 rounded-full object-cover" />
      ) : (
        <div className="h-14 w-14 shrink-0 rounded-full bg-slate-200 flex items-center justify-center"><User className="h-6 w-6 text-slate-500" /></div>
      )}
      <div className="space-y-1 min-w-0">
        <p className="font-semibold">
          Owned by <a href={profilePath(owner.id)} className="underline hover:text-emerald-700" onClick={(e) => openHere(e, () => onOpen(owner.id))}>{owner.name}</a>
        </p>
        <div className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
          <Rating value={owner.average_rating} count={owner.review_count} />
          {owner.is_identity_verified && <span className="flex items-center gap-1"><Shield className="h-4 w-4 text-emerald-600" />Identity verified</span>}
          {owner.member_since && <span>Member since {new Date(owner.member_since).getFullYear()}</span>}
        </div>
        {owner.bio && <p className="whitespace-pre-line break-words">{owner.bio}</p>}
        <Button asChild variant="outline" size="sm" className="mt-2">
          <a href={profilePath(owner.id)} onClick={(e) => openHere(e, () => onOpen(owner.id))}>View Profile</a>
        </Button>
      </div>
    </div>
  )
}

const MORE_SHOWN = 3

/** Other things the same person rents out. Nothing shows if this is the only one, or if it can't load. */
function MoreFromOwner({ item, onOpen, onOpenProfile }) {
  const { id, name } = item.owner
  const [others, setOthers] = useState([])

  useEffect(() => {
    let active = true
    usersAPI.getProfile(id).then(({ data }) => { if (active) setOthers(data.listings.filter((other) => other.id !== item.id)) }).catch(() => {})
    return () => { active = false }
  }, [id, item.id])

  if (others.length === 0) return null
  return (
    <section className="mt-12 border-t pt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-semibold">More gear from {name}</h3>
        {others.length > MORE_SHOWN && (
          <Button asChild variant="outline" size="sm"><a href={profilePath(id)} onClick={(e) => openHere(e, () => onOpenProfile(id))}>See All {others.length + 1} Items</a></Button>
        )}
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {others.slice(0, MORE_SHOWN).map((other) => <EquipmentCard key={other.id} item={other} onOpen={onOpen} />)}
      </div>
    </section>
  )
}

/** One listing, at its own address. `version` changes when a booking may have taken some days. */
export default function ListingPage({ listingId, user, version, onBack, onManage, onRequest, onMessage, onOpen, onOpenProfile, onReport }) {
  const [item, setItem] = useState(null)
  const [dates, setDates] = useState({ blocked_dates: [] })
  const [reviews, setReviews] = useState([])
  const [problem, setProblem] = useState(null)
  const [copied, setCopied] = useState(false)
  const [bookingInView, setBookingInView] = useState(true)
  const booking = useRef(null)
  const userId = user?.id

  const load = useCallback(async () => {
    try {
      const [listing, calendar, reviewList] = await Promise.all([
        equipmentAPI.getById(listingId), equipmentAPI.getBlockedDates(listingId), reviewsAPI.getEquipmentReviews(listingId)
      ])
      setItem(listing.data)
      setDates(calendar.data)
      setReviews(reviewList.data.reviews)
      setProblem(null)
    } catch (err) {
      setProblem(err.response?.status === 404 ? 'This listing is no longer available.' : 'We could not load this listing. Please try again.')
    }
  }, [listingId])

  // The owner's answer differs from a visitor's, so signing in or out loads it again
  useEffect(() => { load() }, [load, userId, version])

  useEffect(() => {
    if (!item) return
    const before = document.title
    document.title = `${item.name} | The Wild Share`
    return () => { document.title = before }
  }, [item])

  const loaded = Boolean(item) && !problem
  useEffect(() => {
    if (!loaded) return
    const watcher = new IntersectionObserver(([entry]) => setBookingInView(entry.isIntersecting), { rootMargin: '0px 0px -80px' })
    watcher.observe(booking.current)
    return () => watcher.disconnect()
  }, [loaded])

  const share = async () => {
    const link = window.location.origin + listingPath(item.id)
    try {
      if (navigator.share) {
        await navigator.share({ title: item.name, url: link })
      } else {
        await navigator.clipboard.writeText(link)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }
    } catch (err) {
      // Closing the share sheet is not a failure
      if (err.name !== 'AbortError') tell(`Copy this link: ${link}`)
    }
  }

  const back = (
    <Button variant="ghost" size="sm" className="-ml-3 mb-4" onClick={onBack}><ChevronLeft className="h-4 w-4 mr-1" />All equipment</Button>
  )
  if (problem) return <div>{back}<p role="alert" className="text-center py-12 text-muted-foreground">{problem}</p></div>
  if (!item) return <div>{back}<p className="text-center py-12 text-muted-foreground">Loading...</p></div>

  const isOwner = dates.blocked_by_owner && item.owner_id === userId
  const included = (item.whats_included || '').split('\n').map((line) => line.trim()).filter(Boolean)
  const prices = [['Day', item.daily_price], ['Week', item.weekly_price], ['Month', item.monthly_price]].filter(([, price]) => price)

  return (
    <div className="max-w-6xl mx-auto">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h2 className="text-3xl font-bold break-words">{item.name}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
            <Rating value={item.average_rating} count={reviews.length} />
            {item.location && <span>📍 {item.location}</span>}
            {item.owner && <span>Owned by <a href={profilePath(item.owner.id)} className="font-medium text-foreground underline hover:text-emerald-700" onClick={(e) => openHere(e, () => onOpenProfile(item.owner.id))}>{item.owner.name}</a></span>}
            <Badge className="bg-emerald-600">{categoryName(item.category)}</Badge>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={share}><Share2 className="h-4 w-4 mr-2" />{copied ? 'Link copied' : 'Share'}</Button>
          <SaveButton item={item} />
          {!isOwner && <Button variant="outline" size="sm" onClick={() => onReport({ equipment_id: item.id, name: item.name })}><Flag className="h-4 w-4 mr-2" />Report</Button>}
        </div>
      </div>

      <PhotoGallery photos={item.image_urls} name={item.name} />

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-8 min-w-0 order-2 lg:order-1">
          <section>
            <h3 className="text-xl font-semibold mb-2">About this item</h3>
            <p className="whitespace-pre-line break-words">{item.description}</p>
            {item.capacity_spec && <p className="mt-3 break-words"><strong>Specs:</strong> {item.capacity_spec}</p>}
            {CONDITIONS[item.condition] && <p className="mt-3"><strong>Condition:</strong> {CONDITIONS[item.condition].join(', ')}.</p>}
          </section>
          {included.length > 0 && (
            <section className="border-t pt-8">
              <h3 className="text-xl font-semibold mb-3">What&apos;s included</h3>
              <ul className="grid gap-2 sm:grid-cols-2">
                {included.map((thing, index) => <li key={index} className="flex gap-2 min-w-0"><Check className="h-5 w-5 shrink-0 text-emerald-600" /><span className="min-w-0 break-words">{thing}</span></li>)}
              </ul>
            </section>
          )}
          {item.owner && <section className="border-t pt-8"><OwnerCard owner={item.owner} onOpen={onOpenProfile} /></section>}
          <section className="border-t pt-8">
            <h3 className="text-xl font-semibold mb-4">Reviews</h3>
            <Reviews reviews={reviews} />
          </section>
          <section className="border-t pt-8 grid gap-6 sm:grid-cols-2 text-sm">
            <div>
              <h3 className="text-base font-semibold mb-2">If you cancel</h3>
              <ul className="space-y-1">
                {CANCELLATION_RULES.map(([when, refund]) => (
                  <li key={when} className="flex justify-between gap-4"><span>{when}</span><span className="text-right">{refund}</span></li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-base font-semibold mb-2">Pickup, damage and late returns</h3>
              <p>You get the pickup address once the owner accepts and your card is charged.</p>
              <p className="mt-2">
                {item.security_deposit > 0
                  ? `There is no deposit to pay. If the item is damaged, lost or not returned, the most your card can be charged is ${money(item.security_deposit)}, and only after we review it.`
                  : 'There is no deposit to pay, and the owner has not set a damage limit.'}
              </p>
              <p className="mt-2">{lateFeeText(Math.round(item.daily_price * 150) / 100)}</p>
              <div className="mt-2"><RentalTermsNote /></div>
            </div>
          </section>
        </div>

        <aside ref={booking} className="order-1 lg:order-2 scroll-mt-4">
          <Card className="lg:sticky lg:top-6">
            <CardContent className="space-y-4">
              <div className="flex gap-6">
                {prices.map(([unit, price]) => (
                  <div key={unit}>
                    <p className="text-xl font-bold text-emerald-600">${price}</p>
                    <p className="text-xs text-muted-foreground">per {unit.toLowerCase()}</p>
                  </div>
                ))}
              </div>
              {isOwner
                ? <OwnerCalendar item={item} dates={dates} onChange={setDates} onManage={onManage} />
                : <BookingBox key={item.id} item={item} blockedDates={dates.blocked_dates} signedIn={!!user} onRequest={onRequest} onMessage={onMessage} />}
            </CardContent>
          </Card>
        </aside>
      </div>
      {item.owner && <MoreFromOwner item={item} onOpen={onOpen} onOpenProfile={onOpenProfile} />}
      {!isOwner && item.can_book && !bookingInView && (
        <div className="md:hidden fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-4 border-t bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <p><strong className="text-lg">${item.daily_price}</strong> <span className="text-sm text-muted-foreground">per day</span></p>
          <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={() => booking.current.scrollIntoView({ behavior: 'smooth' })}>Check Dates</Button>
        </div>
      )}
    </div>
  )
}

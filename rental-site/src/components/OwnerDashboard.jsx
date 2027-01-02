import { useState, useEffect, useCallback } from 'react'
import { Badge } from '@/components/ui/badge.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Card, CardContent } from '@/components/ui/card.jsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs.jsx'
import { CalendarDays, Mountain, Package, Plus } from 'lucide-react'
import EquipmentForm from './EquipmentForm'
import OwnerBookings from './OwnerBookings'
import OwnerPayouts from './OwnerPayouts'
import PhoneSharing from './PhoneSharing'
import { Rating } from './Stars'
import { ask } from '../lib/popups'
import { bookingsAPI, equipmentAPI } from '../lib/api'
import { dateText, errorText, money, useBoostsOn } from '../lib/bookings'

const TAB_STYLE = 'h-auto justify-start gap-3 rounded-xl border-2 border-slate-200 bg-white p-4 cursor-pointer hover:border-emerald-300 data-[state=active]:border-emerald-600 data-[state=active]:bg-emerald-50'

const total = (bookings) => money(bookings.reduce((sum, booking) => sum + booking.owner_payout, 0))

function Summary({ bookings }) {
  const waiting = bookings.filter((booking) => booking.status === 'pending').length
  const coming = bookings.filter((booking) => booking.status === 'confirmed').sort((a, b) => a.start_date.localeCompare(b.start_date))
  const out = bookings.filter((booking) => booking.status === 'active').length
  const cards = [
    ['New requests', waiting, waiting ? 'Answer within 24 hours' : 'All answered'],
    ['Coming up', coming.length, coming.length ? `Next pickup ${dateText(coming[0].start_date)}` : `${out} out now`],
    ['Upcoming payouts', total(bookings.filter((booking) => booking.paid && !booking.owner_paid)), 'Sent the day after each return'],
    ['Paid out', total(bookings.filter((booking) => booking.owner_paid)), 'After our service fee'],
  ]
  return (
    <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
      {cards.map(([label, value, note]) => (
        <div key={label} className="rounded-xl border bg-white p-4">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="text-2xl font-bold">{value}</dd>
          <dd className="text-xs text-muted-foreground">{note}</dd>
        </div>
      ))}
    </dl>
  )
}

function ListingRow({ item, onOpen, onEdit, onPause, onDelete }) {
  return (
    <li className="py-4 flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="flex flex-1 gap-4 min-w-0">
        <div className="h-20 w-20 shrink-0 rounded-md bg-slate-200 flex items-center justify-center overflow-hidden">
          {item.image_urls[0] ? <img src={item.image_urls[0]} alt="" className="h-full w-full object-cover" /> : <Mountain className="h-8 w-8 text-slate-400" />}
        </div>
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-2">
            <strong className="break-words">{item.name}</strong>
            {item.rejection_reason ? <Badge className="bg-red-600">Hidden</Badge> : !item.is_available && <Badge className="bg-slate-500">Paused</Badge>}
            {item.is_boosted && <Badge className="bg-amber-500 text-black">Promoted</Badge>}
          </p>
          <p className="text-sm text-muted-foreground">${item.daily_price} a day{item.location && `, ${item.location}`}</p>
          <Rating value={item.average_rating} />
          {item.rejection_reason && <p className="text-sm text-destructive">Hidden from other people by our team: {item.rejection_reason}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onOpen(item.id)}>View and Calendar</Button>
        <Button size="sm" variant="outline" onClick={() => onEdit(item)}>Edit</Button>
        <Button size="sm" variant="outline" onClick={() => onPause(item)}>{item.is_available ? 'Pause' : 'Resume'}</Button>
        <Button size="sm" variant="outline" className="text-destructive" onClick={() => onDelete(item)}>Delete</Button>
      </div>
    </li>
  )
}

/** Everything an owner needs: money, requests and listings */
export default function OwnerDashboard({ user, onUserChange, listings, fee, onListingsChange, onOpen, onMessage, requestCount, onAnswered, onBoost }) {
  const boostsOn = useBoostsOn()
  const [bookings, setBookings] = useState(null)
  const [tab, setTab] = useState(null)
  const [editing, setEditing] = useState(null) // a listing, or 'new'
  const [error, setError] = useState(null)

  const loadBookings = useCallback(async () => {
    try {
      const { data } = await bookingsAPI.getOwnerBookings()
      setBookings(data.filter((booking) => booking.status !== 'unpaid'))
    } catch {
      setError('We could not load your bookings. Please refresh the page.')
      setBookings((shown) => shown || [])
    }
  }, [])
  // Also when a new request comes in while this page is open
  useEffect(() => { loadBookings() }, [loadBookings, requestCount])

  const change = async (request) => {
    setError(null)
    try {
      await request
    } catch (err) {
      setError(errorText(err, 'We could not save that. Please try again.'))
    }
    onListingsChange()
  }
  const handlePause = (item) => change(equipmentAPI.update(item.id, { is_available: !item.is_available }))
  const handleDelete = async (item) => {
    if (await ask(`Delete ${item.name}? This cannot be undone. To take a break from renting it, pause it instead.`, 'Delete Listing')) change(equipmentAPI.delete(item.id))
  }

  const waiting = bookings?.filter((booking) => booking.status === 'pending').length

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-8">
        <h2 className="text-3xl font-bold">My Equipment</h2>
        <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={() => setEditing('new')}><Plus className="h-4 w-4 mr-2" />List New Equipment</Button>
      </div>

      {bookings?.length > 0 && <Summary bookings={bookings} />}
      <OwnerPayouts />
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}

      {bookings && (
        <Tabs value={tab || (bookings.length > 0 ? 'bookings' : 'listings')} onValueChange={setTab}>
          <TabsList className="mb-6 grid items-stretch h-auto md:h-auto w-full grid-cols-2 gap-3 bg-transparent p-0">
            {[
              ['bookings', CalendarDays, 'Bookings', waiting ? `${waiting} new to answer` : 'Requests and rentals of your gear', waiting],
              ['listings', Package, 'Listings', `${listings.length} ${listings.length === 1 ? 'item' : 'items'} you rent out`],
            ].map(([id, Icon, title, note, count]) => (
              <TabsTrigger key={id} value={id} className={TAB_STYLE}>
                <Icon className="size-6 text-emerald-600" />
                <span className="min-w-0 text-left whitespace-normal">
                  <span className="flex items-center gap-2 text-lg font-bold">{title}{count > 0 && <span className="rounded-full bg-red-500 px-2 text-xs leading-5 text-white" aria-hidden="true">{count}</span>}</span>
                  <span className="block text-xs font-normal text-muted-foreground">{note}</span>
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="bookings">
            <PhoneSharing user={user} onSaved={onUserChange} />
            <OwnerBookings bookings={bookings} onChange={() => { onAnswered(); return loadBookings() }} onMessage={onMessage} />
          </TabsContent>
          <TabsContent value="listings" className="space-y-6">
            <Card>
              <CardContent>
                {listings.length === 0
                  ? <p className="text-center text-muted-foreground py-8">Nothing listed yet. Press "List New Equipment" to add your first item.</p>
                  : <ul className="divide-y">{listings.map((item) => <ListingRow key={item.id} item={item} onOpen={onOpen} onEdit={setEditing} onPause={handlePause} onDelete={handleDelete} />)}</ul>}
              </CardContent>
            </Card>
            {boostsOn && listings.length > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-emerald-900">Listing is free. A boost puts an item at the top of Browse, labeled Promoted.</p>
                <Button size="sm" variant="outline" onClick={onBoost}>See Boosts</Button>
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}

      {editing && (
        <EquipmentForm
          item={editing === 'new' ? null : editing}
          fee={fee}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); setTab('listings'); onListingsChange() }}
        />
      )}
    </div>
  )
}

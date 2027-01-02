import { useState, useEffect, useCallback } from 'react'
import { Badge } from '@/components/ui/badge.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { Shield } from 'lucide-react'
import { ConditionPhotos } from './ConditionPhotos'
import { adminAPI } from '../lib/api'
import { BOOKING_STATUS, dateRange, dateText, errorText, money } from '../lib/bookings'
import { categoryName } from '../lib/categories'
import { listingPath } from '../lib/navigation'

const LISTING_STATUS = {
  pending: ['Not checked yet', 'bg-amber-500 text-black'],
  approved: ['Checked', 'bg-emerald-600'],
  rejected: ['Hidden', 'bg-red-600'],
}

/** One page of rows from the server, loaded again when `version` changes */
function useRows(path, key, filters, version) {
  const [page, setPage] = useState(1)
  const [state, setState] = useState({ rows: null, pages: 1, total: 0 })
  const [problem, setProblem] = useState(null)
  const query = new URLSearchParams(filters).toString()

  useEffect(() => { setPage(1) }, [query])
  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      adminAPI.list(path, { ...Object.fromEntries(new URLSearchParams(query)), page })
        .then(({ data }) => {
          if (!current) return
          setProblem(null)
          // The last row of the last page may be gone
          if (page > 1 && data[key].length === 0) setPage(page - 1)
          else setState({ rows: data[key], pages: data.pages, total: data.total })
        })
        .catch((err) => { if (current) setProblem(errorText(err, 'We could not load this list. Please try again.')) })
    }, 200)
    return () => { current = false; clearTimeout(timer) }
  }, [path, key, query, page, version])

  return { ...state, page, setPage, problem }
}

function List({ list, empty, children }) {
  if (list.problem) return <p role="alert" className="text-destructive">{list.problem}</p>
  if (!list.rows) return <p className="text-muted-foreground">Loading...</p>
  if (list.rows.length === 0) return <p className="text-muted-foreground">{empty}</p>
  return (
    <>
      <ul className="divide-y">{list.rows.map((row) => <li key={row.id} className="py-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">{children(row)}</li>)}</ul>
      {list.pages > 1 && (
        <div className="flex items-center justify-center gap-4 pt-4">
          <Button variant="outline" size="sm" disabled={list.page <= 1} onClick={() => list.setPage(list.page - 1)}>Previous</Button>
          <span className="text-sm">Page {list.page} of {list.pages}</span>
          <Button variant="outline" size="sm" disabled={list.page >= list.pages} onClick={() => list.setPage(list.page + 1)}>Next</Button>
        </div>
      )}
    </>
  )
}

const Actions = ({ children }) => <div className="flex flex-wrap gap-2 md:justify-end shrink-0">{children}</div>
const Muted = ({ children }) => <p className="text-sm text-muted-foreground break-words">{children}</p>
const ListingLink = ({ item }) => <a href={listingPath(item.id)} target="_blank" rel="noreferrer" className="font-semibold underline">{item.name}</a>

function ListingActions({ item, act }) {
  return item.approval_status === 'rejected' ? (
    <Button size="sm" onClick={() => act.show(item)}>Show Again</Button>
  ) : (
    <>
      {item.approval_status === 'pending' && <Button size="sm" onClick={() => act.show(item)}>Mark as Checked</Button>}
      <Button size="sm" variant="outline" onClick={() => act.hide(item)}>Hide</Button>
    </>
  )
}

function BanButton({ person, act }) {
  if (person.is_admin) return null
  return person.is_banned
    ? <Button size="sm" variant="outline" onClick={() => act.unban(person)}>Lift Ban</Button>
    : <Button size="sm" variant="destructive" onClick={() => act.ban(person)}>Ban</Button>
}

function Reports({ act, version }) {
  const list = useRows('reports', 'reports', {}, version)
  return (
    <List list={list} empty="No open reports.">
      {(report) => (
        <>
          <div className="space-y-1 min-w-0">
            <p>
              <strong>{report.reason}</strong>: {report.equipment ? <ListingLink item={report.equipment} /> : `${report.user.first_name} ${report.user.last_name}`}
            </p>
            {report.note && <p className="whitespace-pre-line break-words">{report.note}</p>}
            <Muted>
              About {report.user.email}, reported {report.times_reported} {report.times_reported === 1 ? 'time' : 'times'} in total.
              Sent by {report.reporter_email} on {new Date(report.created_at).toLocaleDateString()}.
            </Muted>
          </div>
          <Actions>
            {report.equipment && <ListingActions item={report.equipment} act={act} />}
            <BanButton person={report.user} act={act} />
            <Button size="sm" variant="outline" onClick={() => act.closeReport(report)}>Done</Button>
          </Actions>
        </>
      )}
    </List>
  )
}

const waitsForAnswer = (booking) => ['damage', 'late'].some((kind) => booking[`${kind}_status`] === 'requested' && !booking[`${kind}_can_be_charged`])

function Bookings({ act, version, decisionsOnly }) {
  const list = useRows('bookings', 'bookings', decisionsOnly ? { status: 'decision' } : {}, version)
  return (
    <List list={list} empty={decisionsOnly ? 'Nothing is waiting for a decision.' : 'No bookings yet.'}>
      {(booking) => (
        <>
          <div className="space-y-1 min-w-0">
            <p className="flex flex-wrap items-center gap-2">
              <strong>{booking.equipment?.name}</strong>
              <Badge className={BOOKING_STATUS[booking.status]?.color}>{BOOKING_STATUS[booking.status]?.label || booking.status}</Badge>
            </p>
            <Muted>
              {dateRange(booking.start_date, booking.end_date)}{booking.extended_to && ` (extended to ${dateText(booking.extended_to)})`}, {money(booking.total_cost)}{booking.refund_amount > 0 && `, ${money(booking.refund_amount)} refunded`}
            </Muted>
            <Muted>Renter: {booking.renter?.email}. Owner: {booking.owner?.email}.</Muted>
            {booking.problem_status === 'open' && <p className="break-words">Renter problem: {booking.problem_note}</p>}
            {booking.damage_status === 'requested' && <p className="break-words">Damage, {money(booking.damage_amount)}: {booking.damage_note}</p>}
            {booking.damage_status && booking.damage_answer && <p className="break-words">Renter says: {booking.damage_answer}</p>}
            {booking.late_status === 'requested' && <p className="break-words">Late return, {booking.late_days} x {money(booking.late_daily_fee)} = {money(booking.late_amount)}: {booking.late_note}</p>}
            {booking.late_status && booking.late_answer && <p className="break-words">Renter says: {booking.late_answer}</p>}
            {waitsForAnswer(booking) && <p className="text-amber-700">The renter has 2 days to answer. You can approve after that, or reject now.</p>}
            <ConditionPhotos booking={booking} />
          </div>
          <Actions>
            {booking.problem_status === 'open' && <Button size="sm" onClick={() => act.refund(booking)}>Decide Refund</Button>}
            {booking.damage_status === 'requested' && (
              <>
                <Button size="sm" disabled={!booking.damage_can_be_charged} onClick={() => act.damage(booking, true)}>Approve Charge</Button>
                <Button size="sm" variant="outline" onClick={() => act.damage(booking, false)}>Reject</Button>
              </>
            )}
            {booking.late_status === 'requested' && (
              <>
                <Button size="sm" disabled={!booking.late_can_be_charged} onClick={() => act.late(booking, true)}>Approve Late Fee</Button>
                <Button size="sm" variant="outline" onClick={() => act.late(booking, false)}>Reject Late Fee</Button>
              </>
            )}
          </Actions>
        </>
      )}
    </List>
  )
}

function Filter({ label, options, value, onChange, search, onSearch }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row mb-4">
      <Input type="search" aria-label={`Search ${label}`} placeholder={`Search ${label}`} value={search} onChange={(e) => onSearch(e.target.value)} />
      <select aria-label={`Show ${label}`} className="h-10 md:h-9 px-3 border border-input rounded-md bg-white text-base md:text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </div>
  )
}

function People({ act, version }) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const list = useRows('users', 'users', { search, status }, version)
  return (
    <>
      <Filter label="people" options={[['', 'Everyone'], ['banned', 'Banned']]} value={status} onChange={setStatus} search={search} onSearch={setSearch} />
      <List list={list} empty="Nobody matches.">
        {(person) => (
          <>
            <div className="space-y-1 min-w-0">
              <p className="flex flex-wrap items-center gap-2">
                <strong>{person.first_name} {person.last_name}</strong>
                {person.is_admin && <Badge variant="outline">Admin</Badge>}
                {person.is_identity_verified && <Badge variant="outline">Identity verified</Badge>}
                {person.is_banned && <Badge className="bg-red-600">Banned</Badge>}
              </p>
              <Muted>{person.email}{person.phone && `, ${person.phone}`}</Muted>
              <Muted>
                {person.listing_count} {person.listing_count === 1 ? 'listing' : 'listings'}, {person.completed_rentals || 0} completed rentals.
                Joined {new Date(person.created_at).toLocaleDateString()}.
              </Muted>
              {person.ban_reason && <Muted>Ban reason: {person.ban_reason}</Muted>}
            </div>
            <Actions>
              <BanButton person={person} act={act} />
              {!person.is_admin && <Button size="sm" variant="outline" onClick={() => act.deletePerson(person)}>Delete</Button>}
            </Actions>
          </>
        )}
      </List>
    </>
  )
}

function Listings({ act, version }) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('pending')
  const list = useRows('equipment', 'equipment', { search, status }, version)
  return (
    <>
      <Filter label="listings" options={[['pending', 'Not checked yet'], ['approved', 'Checked'], ['rejected', 'Hidden'], ['', 'All']]}
        value={status} onChange={setStatus} search={search} onSearch={setSearch} />
      <List list={list} empty="No listings here.">
        {(item) => {
          const [label, color] = LISTING_STATUS[item.approval_status] || LISTING_STATUS.pending
          return (
            <>
              <div className="flex gap-4 min-w-0">
                {item.image_urls[0] && <img src={item.image_urls[0]} alt="" className="h-20 w-20 shrink-0 rounded-md object-cover" />}
                <div className="space-y-1 min-w-0">
                  <p className="flex flex-wrap items-center gap-2"><ListingLink item={item} /><Badge className={color}>{label}</Badge></p>
                  <Muted>{categoryName(item.category)}, ${item.daily_price} a day, {item.location || 'no location'}</Muted>
                  <p className="text-sm line-clamp-2 break-words">{item.description}</p>
                  <Muted>Owner: {item.owner_email}</Muted>
                  {item.rejection_reason && <Muted>Hidden because: {item.rejection_reason}</Muted>}
                </div>
              </div>
              <Actions>
                <ListingActions item={item} act={act} />
                <Button size="sm" variant="outline" onClick={() => act.deleteListing(item)}>Delete</Button>
              </Actions>
            </>
          )
        }}
      </List>
    </>
  )
}

/** Asks for the reason or amount an action needs, and shows why it failed */
function ActionDialog({ action, onClose, onDone }) {
  const [value, setValue] = useState(action.initial || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await action.run(value)
      onDone()
    } catch (err) {
      setError(errorText(err, 'We could not save that. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{action.title}</DialogTitle>
          <DialogDescription>{action.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {action.input && (
            <div>
              <Label htmlFor="action_value">{action.input}</Label>
              {action.max === undefined
                ? <Textarea id="action_value" required maxLength={1000} value={value} onChange={(e) => setValue(e.target.value)} />
                : <Input id="action_value" type="number" required min="0" max={action.max} step="0.01" value={value} onChange={(e) => setValue(e.target.value)} />}
            </div>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1" variant={action.danger ? 'destructive' : 'default'} disabled={busy}>{busy ? 'Saving...' : action.button}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function AdminDashboard({ user, onExit, onLogout }) {
  const [stats, setStats] = useState(null)
  const [version, setVersion] = useState(0)
  const [action, setAction] = useState(null)
  const [problem, setProblem] = useState(null)

  const refresh = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => {
    adminAPI.getStats().then(({ data }) => setStats(data)).catch(() => setProblem('We could not load the overview. Please try again.'))
  }, [version])

  const now = async (request) => {
    try {
      await request
      setProblem(null)
    } catch (err) {
      setProblem(errorText(err, 'We could not save that. Please try again.'))
    }
    refresh()
  }

  const act = {
    show: (item) => now(adminAPI.approve(item.id)),
    unban: (person) => now(adminAPI.unban(person.id)),
    closeReport: (report) => now(adminAPI.closeReport(report.id)),
    hide: (item) => setAction({
      title: `Hide ${item.name}`, description: 'Nobody else will see it or book it. Bookings already made go ahead. We email the owner your reason.',
      input: 'Reason, shown to the owner', button: 'Hide Listing', danger: true, run: (reason) => adminAPI.hide(item.id, reason)
    }),
    ban: (person) => setAction({
      title: `Ban ${person.first_name} ${person.last_name}`, description: 'They are signed out and their listings are hidden. Check their open bookings afterwards, because those stay as they are.',
      input: 'Reason, for your records', button: 'Ban', danger: true, run: (reason) => adminAPI.ban(person.id, reason)
    }),
    deletePerson: (person) => setAction({
      title: `Delete ${person.first_name} ${person.last_name}`, description: 'This removes their personal details and listings and cannot be undone. Payment records and messages stay. To keep someone out, ban them instead.',
      button: 'Delete', danger: true, run: () => adminAPI.deleteUser(person.id)
    }),
    deleteListing: (item) => setAction({
      title: `Delete ${item.name}`, description: 'This cannot be undone. Payment records stay. To take it down for now, hide it instead.',
      button: 'Delete', danger: true, run: () => adminAPI.deleteListing(item.id)
    }),
    refund: (booking) => {
      const left = Math.round((booking.total_cost - booking.refund_amount) * 100) / 100
      setAction({
        title: 'Decide Refund', description: `The renter can get back up to ${money(left)}. The owner is paid from the rest.`,
        input: 'Refund ($), or 0 for none', initial: '0', max: left, button: 'Save Decision', run: (amount) => adminAPI.resolveProblem(booking.id, amount)
      })
    },
    damage: (booking, approve) => setAction(approve ? {
      title: 'Approve Charge', description: `This charges the renter's saved card ${money(booking.damage_amount)} and sends it to the owner.`,
      button: 'Charge Renter', run: () => adminAPI.resolveDamage(booking.id, true)
    } : {
      title: 'Reject Damage Report', description: 'The renter will not be charged.',
      button: 'Reject Report', run: () => adminAPI.resolveDamage(booking.id, false)
    }),
    late: (booking, approve) => setAction(approve ? {
      title: 'Approve Late Fee', description: `This charges the renter's saved card ${money(booking.late_amount)} and sends it to the owner, minus the service fee.`,
      button: 'Charge Renter', run: () => adminAPI.resolveLate(booking.id, true)
    } : {
      title: 'Reject Late Report', description: 'The renter will not be charged.',
      button: 'Reject Report', run: () => adminAPI.resolveLate(booking.id, false)
    }),
  }

  const waiting = stats ? stats.open_reports + stats.open_decisions : 0
  const cards = stats && [
    ['People', stats.total_users, `${stats.banned_users} banned`],
    ['Listings', stats.total_equipment, `${stats.unchecked_equipment} not checked yet`],
    ['Paid bookings', stats.paid_bookings, `${money(stats.rental_total)} after refunds`],
    ['Service fees', money(stats.fee_total), 'Before card costs'],
  ]
  const sections = [
    ['todo', `To Do${waiting ? ` (${waiting})` : ''}`],
    ['people', 'People'],
    ['listings', 'Listings'],
    ['bookings', 'Bookings'],
  ]

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <header className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white">
        <div className="max-w-6xl mx-auto px-4 py-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold flex items-center gap-2"><Shield className="h-6 w-6" />Admin</h1>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-sm">{user.email}</span>
            <Button variant="secondary" size="sm" onClick={onExit}>Back to Site</Button>
            <Button variant="secondary" size="sm" onClick={onLogout}>Logout</Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">
        {problem && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{problem}</p>}
        {cards && (
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {cards.map(([label, value, note]) => (
              <div key={label} className="rounded-xl border bg-white p-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-2xl font-bold">{value}</dd>
                <dd className="text-xs text-muted-foreground">{note}</dd>
              </div>
            ))}
          </dl>
        )}

        <Tabs defaultValue="todo">
          <TabsList className="mb-4 w-full sm:w-auto">
            {sections.map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
          </TabsList>
          <TabsContent value="todo" className="space-y-6">
            <Card>
              <CardHeader><CardTitle>Reports</CardTitle><CardDescription>Hide the listing or ban the person if you need to, then press Done.</CardDescription></CardHeader>
              <CardContent><Reports act={act} version={version} /></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Money Decisions</CardTitle><CardDescription>Problems renters reported, and damage and late returns owners reported.</CardDescription></CardHeader>
              <CardContent><Bookings act={act} version={version} decisionsOnly /></CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="people"><Card><CardContent><People act={act} version={version} /></CardContent></Card></TabsContent>
          <TabsContent value="listings">
            <Card>
              <CardHeader><CardDescription>New listings show on the site right away. Check them here and hide any that break the rules.</CardDescription></CardHeader>
              <CardContent><Listings act={act} version={version} /></CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="bookings"><Card><CardContent><Bookings act={act} version={version} /></CardContent></Card></TabsContent>
        </Tabs>
      </main>

      {action && <ActionDialog action={action} onClose={() => setAction(null)} onDone={() => { setAction(null); setProblem(null); refresh() }} />}
    </div>
  )
}

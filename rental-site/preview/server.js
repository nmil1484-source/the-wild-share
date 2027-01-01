import { AxiosError } from 'axios'
import { addDays, differenceInCalendarDays, eachDayOfInterval, format, parseISO, subDays } from 'date-fns'
import api from '../src/lib/api.js'
import { bookings, equipment, ME, messages, people, reviews, day } from './samples.js'
import { nearPlace, suggest } from './places.js'

const FEE = 8
const saved = new Set([1, 9])
const person = (id) => people.find((one) => one.id === id)
const listing = (id) => equipment.find((one) => one.id === id)
const nextId = (rows) => Math.max(0, ...rows.map((row) => row.id)) + 1
const mean = (values) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length * 10) / 10 : 0)

class Refused extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}
const mustFind = (row) => { if (!row) throw new Refused('Not found', 404); return row }

function showItem(item) {
  const owner = person(item.owner_id)
  const rest = { ...item }
  for (const hidden of ['pickup_address', 'taken', 'blocked']) delete rest[hidden]
  return {
    ...rest, image_url: item.image_urls[0] || null,
    average_rating: mean(reviews.filter((review) => review.equipment_id === item.id).map((review) => review.equipment_rating)),
    owner: { id: owner.id, name: owner.name, profile_image_url: owner.profile_image_url, is_identity_verified: owner.is_identity_verified, member_since: owner.created_at },
  }
}

const showReview = (review) => ({ ...review, reviewer_name: person(review.reviewer_id).name, equipment_name: listing(review.equipment_id).name })

const nights = (start, end) => (end > start ? eachDayOfInterval({ start: parseISO(start), end: subDays(parseISO(end), 1) }).map((date) => format(date, 'yyyy-MM-dd')) : [])
const booked = (item) => [...item.taken, ...bookings.filter((b) => b.equipment_id === item.id && ['confirmed', 'active'].includes(b.status)).flatMap((b) => nights(b.start_date, b.end_date))]
const closedDays = (item) => [...new Set([...booked(item), ...item.blocked])]
const isOpen = (item, start, end) => !closedDays(item).some((date) => date >= start && date < end)

// The same rule as rental_price() in backend/src/pricing.py
function priceFor(item, days) {
  const prices = [[1, item.daily_price], [7, item.weekly_price], [30, item.monthly_price]].filter(([, price]) => price)
  const best = [0]
  for (let n = 1; n <= days; n += 1) best.push(Math.min(...prices.map(([length, price]) => best[Math.max(0, n - length)] + Number(price))))
  return best[days]
}

function quote(item, { start_date: start, end_date: end }) {
  if (!start || !end || end <= start) throw new Refused('The return date must be after the pickup date')
  if (start < day(0)) throw new Refused('The pickup date has passed')
  return terms(item, start, end)
}

function terms(item, start, end) {
  const days = differenceInCalendarDays(parseISO(end), parseISO(start))
  const cost = priceFor(item, days)
  return { total_days: days, total_cost: cost, deposit_amount: Number(item.security_deposit) || 0, fee_percent: FEE, owner_payout: Math.round(cost * (100 - FEE)) / 100, available: isOpen(item, start, end) }
}

function showBooking(booking) {
  const item = listing(booking.equipment_id)
  const shared = ['confirmed', 'active', 'completed'].includes(booking.status)
  const contact = (one) => ({ id: one.id, name: one.name, ...(shared ? { email: one.email, phone: one.phone } : {}) })
  const price = terms(item, booking.start_date, booking.end_date)
  const daysLeft = differenceInCalendarDays(parseISO(booking.start_date), new Date())
  return {
    ...booking, ...price, paid: shared, refund_amount: 0, payout_date: format(addDays(parseISO(booking.start_date), 1), 'yyyy-MM-dd'),
    refund_if_cancelled: booking.status === 'confirmed' ? price.total_cost * (daysLeft >= 2 ? 1 : daysLeft === 1 ? 0.5 : 0) : null,
    equipment: showItem(item), pickup_address: shared ? item.pickup_address : null,
    renter: contact(person(booking.renter_id)), owner: contact(person(item.owner_id)),
    can_review: booking.status === 'completed' && !booking.reviewed, has_review: Boolean(booking.reviewed),
  }
}
const newestFirst = (rows) => [...rows].sort((a, b) => b.id - a.id)

async function search(params) {
  const words = (params.search || '').toLowerCase().split(/\s+/).filter(Boolean)
  const { center, matches, miles } = await nearPlace(params.location || '')
  const within = Number(params.within === undefined ? 25 : params.within)
  const found = equipment.filter((item) => item.is_available && !item.is_deleted
    && words.every((word) => [item.name, item.description, item.capacity_spec, item.category, item.location].join(' ').toLowerCase().includes(word))
    && (!params.location || matches(item.location) || (center && within && miles(item) <= within))
    && (!params.category || params.category === 'all' || item.category === params.category)
    && (!params.min_price || item.daily_price >= Number(params.min_price))
    && (!params.max_price || item.daily_price <= Number(params.max_price))
    && (!params.start_date || !params.end_date || isOpen(item, params.start_date, params.end_date)))
    .map((item) => ({ ...showItem(item), ...(center && item.latitude != null ? { miles_away: Math.round(miles(item)) } : {}) }))
  const newest = (a, b) => b.created_at.localeCompare(a.created_at)
  const orders = {
    price_asc: (a, b) => a.daily_price - b.daily_price, price_desc: (a, b) => b.daily_price - a.daily_price,
    rating: (a, b) => b.average_rating - a.average_rating, distance: (a, b) => (a.miles_away ?? 1e9) - (b.miles_away ?? 1e9),
  }
  const order = orders[params.sort_by] || ((a, b) => b.is_boosted - a.is_boosted)
  return { found: found.sort((a, b) => order(a, b) || newest(a, b)), center }
}

function write(equipmentId, from, to, text) {
  const message = { id: nextId(messages), equipment_id: equipmentId, sender_id: from, receiver_id: to, message: text, is_read: false, created_at: new Date().toISOString() }
  messages.push(message)
  return message
}
const showMessage = (message) => ({ ...message, sender_name: person(message.sender_id).name, receiver_name: person(message.receiver_id).name })

function inbox() {
  const groups = new Map()
  for (const message of messages) {
    const partner = message.sender_id === ME ? message.receiver_id : message.sender_id
    const key = `${message.equipment_id}_${partner}`
    groups.set(key, { last: message, partner, unread: (groups.get(key)?.unread || 0) + (message.receiver_id === ME && !message.is_read ? 1 : 0) })
  }
  return [...groups.values()].sort((a, b) => b.last.id - a.last.id).map(({ last, partner, unread }) => ({
    equipment_id: last.equipment_id, equipment_name: listing(last.equipment_id).name, partner_id: partner, partner_name: person(partner).name,
    partner_image_url: null, last_message: last.message, last_message_time: last.created_at, unread_count: unread,
  }))
}

const calendar = (item) => ({ blocked_dates: closedDays(item), ...(item.owner_id === ME ? { blocked_by_owner: item.blocked } : {}) })
const FIELDS = ['name', 'description', 'category', 'daily_price', 'weekly_price', 'monthly_price', 'capacity_spec', 'location', 'pickup_address', 'security_deposit', 'image_urls', 'is_available']
const PRICES = ['daily_price', 'weekly_price', 'monthly_price', 'security_deposit']

async function fill(item, data) {
  for (const field of FIELDS) if (field in data) item[field] = PRICES.includes(field) ? Number(data[field]) || null : data[field]
  const { center } = await nearPlace(item.location || '')
  Object.assign(item, { latitude: center?.[0] ?? null, longitude: center?.[1] ?? null })
  return { ...showItem(item), pickup_address: item.pickup_address }
}

const sessionFor = () => ({ access_token: 'preview', user: person(ME) })

const ROUTES = [
  ['get', '/auth/me', () => person(ME)],
  ['post', '/auth/(login|register)', sessionFor],
  ['put', '/auth/profile', ({ data }) => { const me = Object.assign(person(ME), data); return { message: 'Saved', user: me } }],
  ['get', '/rental-fee', () => ({ fee_percent: FEE })],
  ['get', '/agreements', () => ({})],
  ['get', '/bookings/(\\d+)/agreements', () => ({ needed: [], signed: [] })],
  ['get', '/places', async ({ params }) => ({ places: params.q ? await suggest(params.q) : [] })],
  ['get', '/equipment', async ({ params }) => {
    const { found, center } = await search(params)
    const from = Number(params.offset) || 0
    const size = Number(params.limit) || 50
    return { equipment: found.slice(from, from + size), near: Boolean(center), total_count: found.length, has_more: from + size < found.length }
  }],
  ['get', '/equipment/map', async ({ params }) => {
    const { found, center } = await search(params)
    return { equipment: found.filter((item) => item.latitude != null), total_count: found.length, center }
  }],
  ['post', '/equipment', async ({ data }) => {
    const item = { id: nextId(equipment), owner_id: ME, image_urls: [], is_available: true, is_deleted: false, is_boosted: false, taken: [], blocked: [], created_at: new Date().toISOString() }
    const shown = await fill(item, data)
    equipment.push(item)
    return { message: 'Listed', equipment: shown }
  }],
  ['get', '/equipment/(\\d+)', ({ id }) => {
    const item = mustFind(listing(id))
    const owner = person(item.owner_id)
    const about = reviews.filter((review) => listing(review.equipment_id).owner_id === owner.id)
    const shown = showItem(item)
    return { ...shown, can_book: true, owner: { ...shown.owner, bio: owner.bio, average_rating: mean(about.map((review) => review.owner_rating)), review_count: about.length } }
  }],
  ['put', '/equipment/(\\d+)', async ({ id, data }) => ({ message: 'Saved', equipment: await fill(mustFind(listing(id)), data) })],
  ['delete', '/equipment/(\\d+)', ({ id }) => { Object.assign(mustFind(listing(id)), { is_deleted: true }); return { message: 'Deleted' } }],
  ['get', '/my-equipment', () => newestFirst(equipment.filter((item) => item.owner_id === ME && !item.is_deleted)).map((item) => ({ ...showItem(item), pickup_address: item.pickup_address, rejection_reason: null }))],
  ['get', '/equipment/(\\d+)/blocked-dates', ({ id }) => calendar(mustFind(listing(id)))],
  ['put', '/equipment/(\\d+)/blocked-dates', ({ id, data }) => {
    const item = mustFind(listing(id))
    const days = eachDayOfInterval({ start: parseISO(data.start_date), end: parseISO(data.end_date) }).map((date) => format(date, 'yyyy-MM-dd'))
    item.blocked = data.blocked ? [...new Set([...item.blocked, ...days])] : item.blocked.filter((date) => !days.includes(date))
    return calendar(item)
  }],
  ['get', '/equipment/(\\d+)/estimate', ({ id, params }) => quote(mustFind(listing(id)), params)],
  ['get', '/equipment/(\\d+)/reviews', ({ id }) => ({ reviews: newestFirst(reviews.filter((review) => review.equipment_id === id)).map(showReview) })],
  ['get', '/my-bookings', () => newestFirst(bookings.filter((booking) => booking.renter_id === ME)).map(showBooking)],
  ['get', '/owner-bookings', () => newestFirst(bookings.filter((booking) => listing(booking.equipment_id).owner_id === ME)).map(showBooking)],
  ['post', '/bookings', ({ data }) => {
    const item = mustFind(listing(data.equipment_id))
    if (!quote(item, data).available) throw new Refused('This item is not available for some of these dates')
    const booking = { id: nextId(bookings), equipment_id: item.id, renter_id: ME, start_date: data.start_date, end_date: data.end_date, status: 'unpaid', owner_paid: false, created_at: new Date().toISOString() }
    bookings.push(booking)
    return { booking: showBooking(booking) }
  }],
  // The real site asks for a card here
  ['post', '/bookings/(\\d+)/payment', ({ id }) => {
    const booking = mustFind(bookings.find((one) => one.id === id))
    if (booking.status === 'unpaid') {
      booking.status = 'pending'
      globalThis.preview.notice('The real site asks for a card here. The preview skips that step.')
    }
    return { status: booking.status }
  }],
  ['put', '/bookings/(\\d+)/status', ({ id, data }) => {
    const booking = mustFind(bookings.find((one) => one.id === id))
    booking.status = data.status
    return { booking: showBooking(booking) }
  }],
  ['post', '/bookings/(\\d+)/review', ({ id, data }) => {
    const booking = mustFind(bookings.find((one) => one.id === id))
    booking.reviewed = true
    reviews.push({ ...data, id: nextId(reviews), equipment_id: booking.equipment_id, reviewer_id: ME, created_at: new Date().toISOString() })
    return { message: 'Saved' }
  }],
  ['get', '/messages', inbox],
  ['get', '/messages/unread-count', () => ({ unread_count: messages.filter((message) => message.receiver_id === ME && !message.is_read).length })],
  ['get', '/equipment/(\\d+)/messages', ({ id, params }) => {
    const partner = Number(params.partner_id)
    const thread = messages.filter((message) => message.equipment_id === id && [message.sender_id, message.receiver_id].includes(partner))
    for (const message of thread) if (message.receiver_id === ME) message.is_read = true
    return thread.filter((message) => (!params.after || message.id > params.after) && (!params.before || message.id < params.before)).map(showMessage)
  }],
  ['post', '/equipment/(\\d+)/messages', ({ id, data }) => {
    const sent = write(id, ME, Number(data.partner_id), data.message)
    setTimeout(() => write(id, Number(data.partner_id), ME, 'Thanks for your message! This is an automatic sample reply.'), 2500)
    return { data: showMessage(sent) }
  }],
  ['get', '/users/(\\d+)', ({ id }) => {
    const owner = mustFind(person(id))
    const about = newestFirst(reviews.filter((review) => listing(review.equipment_id).owner_id === id)).map(showReview)
    return {
      id, name: owner.name, profile_image_url: owner.profile_image_url, bio: owner.bio, city: owner.city, state: owner.state, is_identity_verified: owner.is_identity_verified, member_since: owner.created_at,
      average_rating: mean(about.map((review) => review.owner_rating)), review_count: about.length, reviews: about,
      listings: equipment.filter((item) => item.owner_id === id && !item.is_deleted && item.is_available).map(showItem),
    }
  }],
  ['get', '/saved', () => equipment.filter((item) => saved.has(item.id) && !item.is_deleted).map(showItem)],
  ['put', '/saved/(\\d+)', ({ id }) => { saved.add(id); return { saved: true } }],
  ['delete', '/saved/(\\d+)', ({ id }) => { saved.delete(id); return { saved: false } }],
  ['get', '/stripe/check-onboarding-status', () => ({ onboarding_complete: true, has_account: true })],
  ['post', '/upload/images', ({ data }) => ({ image_urls: data.getAll('files').map((file) => URL.createObjectURL(file)) })],
  ['post', '/reports', () => ({ message: 'Sent' })],
].map(([method, path, answer]) => ({ method, path: new RegExp(`^${path}$`), answer }))

/** Answers from the samples above instead of sending anything */
api.defaults.adapter = async (config) => {
  const respond = (status, data) => ({ status, data, statusText: '', headers: {}, config, request: null })
  await new Promise((resolve) => setTimeout(resolve, 120))
  const route = ROUTES.find(({ method, path }) => method === config.method && path.test(config.url))
  try {
    if (!route) throw new Refused('This is turned off in the preview.')
    const [, part] = route.path.exec(config.url)
    const data = typeof config.data === 'string' ? JSON.parse(config.data) : config.data
    return respond(200, structuredClone(await route.answer({ id: Number(part), params: config.params || {}, data })))
  } catch (err) {
    if (!(err instanceof Refused)) console.error(err)
    const message = err instanceof Refused ? err.message : 'The preview could not do that.'
    throw new AxiosError(message, 'ERR_PREVIEW', config, null, respond(err.status || 500, { error: message }))
  }
}

globalThis.preview.storage.setItem('access_token', 'preview')
globalThis.preview.storage.setItem('user', JSON.stringify(person(ME)))

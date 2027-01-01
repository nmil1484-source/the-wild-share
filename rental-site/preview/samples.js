import { addDays, format } from 'date-fns'

export const day = (n) => format(addDays(new Date(), n), 'yyyy-MM-dd')
const moment = (n) => addDays(new Date(), n).toISOString()

export const ME = 1
export const people = [
  [1, 'Alex', 'Sample', 'San Diego', 'CA', 'Weekend camper. This is the sample person you are using in the preview.'],
  [2, 'Maya', 'Sample', 'San Diego', 'CA', 'Sample owner. Out on the water most mornings, and happy to show you how everything works.'],
  [3, 'Jordan', 'Sample', 'Reno', 'NV', 'Sample owner. Bikes and camping gear for the Sierra.'],
  [4, 'Priya', 'Sample', 'Denver', 'CO', 'Sample owner. Power and kitchen kit for longer trips.'],
  [5, 'Sam', 'Sample', 'San Diego', 'CA', 'Sample renter.'],
].map(([id, first_name, last_name, city, state, bio]) => ({
  id, first_name, last_name, city, state, bio, name: `${first_name} (sample)`, email: `${first_name.toLowerCase()}@example.com`, phone: '555-0100',
  address: '', zip_code: '', user_type: 'both', is_admin: false, profile_image_url: null, is_identity_verified: id === 2 || id === 3,
  stripe_onboarding_complete: true, created_at: moment(-300 + id * 20),
}))

const items = [
  // owner, name, category, day, week, month, specs, place, latitude, longitude, deposit, photo, description
  [2, 'Two-person kayak', 'water', 45, 220, null, '12.5 ft, holds 475 lb', 'San Diego, CA', 32.72, -117.16, 150, 'kayak', 'Stable sit-on-top kayak with two paddles, two life vests and a roof strap kit. Great for the bay.'],
  [2, 'Inflatable paddle board', 'water', 30, 150, null, '10.6 ft, holds 300 lb', 'Encinitas, CA', 33.04, -117.29, 75, 'paddleboard', 'Comes with a pump, leash, paddle and a backpack to carry it all. Takes ten minutes to set up.'],
  [1, 'Four-person tent', 'camping', 25, 120, 300, 'Sleeps 4, weighs 9 lb', 'San Diego, CA', 32.72, -117.16, 60, 'tent', 'Roomy dome tent with a rain cover and footprint. Cleaned and dried after every trip.'],
  [1, 'Hard cooler, 45 quart', 'camping', 12, 55, null, 'Keeps ice for about 4 days', 'San Diego, CA', 32.72, -117.16, 40, 'cooler', 'Holds food for a family weekend. Two cup holders in the lid.'],
  [3, 'Full-suspension mountain bike', 'bikes', 65, 320, null, 'Size M, fits riders 5\'5" to 5\'9"', 'Reno, NV', 39.53, -119.81, 300, 'bike', 'Trail bike with fresh brakes and tires. Helmet and a small repair kit included.'],
  [3, 'Hitch bike rack', 'bikes', 18, 80, null, 'Carries 3 bikes, 2 inch hitch', 'Sparks, NV', 39.53, -119.75, 50, 'rack', 'Tilts down so you can open the trunk. Locks for the bikes and the hitch.'],
  [3, 'Canoe with paddles', 'water', 50, 240, null, '16 ft, holds 800 lb', 'Truckee, CA', 39.33, -120.18, 150, 'canoe', 'Classic lake canoe for two people and a cooler. Three life vests included.'],
  [4, 'Portable power station', 'power', 35, 170, 420, '1,000 watt-hours', 'Denver, CO', 39.74, -104.98, 200, 'power', 'Runs a small fridge overnight and charges phones and laptops. Plugs into the wall, a car or solar.'],
  [4, 'Folding solar panel', 'power', 20, 95, 240, '200 watts', 'Boulder, CO', 40.01, -105.27, 100, 'solar', 'Folds flat and stands up by itself. Works with most power stations.'],
  [4, 'Two-burner camp stove', 'camping', 14, 65, null, '20,000 BTU', 'Denver, CO', 39.74, -104.98, 30, 'stove', 'Sets up in a minute and packs into its own case. Bring your own propane.'],
  [3, 'Double hammock with straps', 'gear', 8, 35, null, 'Holds 500 lb', 'Reno, NV', 39.53, -119.81, 0, 'hammock', 'Hangs between two trees in two minutes. The straps are wide, so they are kind to the bark.'],
  [2, 'Fishing rod and tackle set', 'gear', 15, 70, null, 'Two 7 ft rods', 'Oceanside, CA', 33.2, -117.38, 30, 'fishing', 'Two rods with reels, line and a small tackle box. Good for the pier or the lake.'],
]

export const equipment = items.map(([owner_id, name, category, daily_price, weekly_price, monthly_price, capacity_spec, location, latitude, longitude, security_deposit, photo, description], i) => ({
  id: i + 1, owner_id, name, category, daily_price, weekly_price, monthly_price, capacity_spec, location, latitude, longitude, security_deposit,
  description: `${description}\n\nThis is a sample listing for the preview.`,
  image_urls: [`./photos/${photo}.png`], pickup_address: '1 Sample Street', is_available: true, is_deleted: false,
  is_boosted: i === 0, boost_expires_at: i === 0 ? moment(5) : null, is_homepage_featured: false, created_at: moment(-i - 1), taken: i === 0 ? [day(9), day(10)] : [], blocked: [],
}))

export const reviews = [
  [1, 5, 5, 5, 'Sample review: easy to launch, and everything was ready when I arrived.', 'Quick to answer.', -40],
  [5, 1, 5, 4, 'Sample review: shifted perfectly all weekend.', 'Explained the local trails.', -25],
  [5, 5, 4, 5, 'Sample review: a great bike, a little heavy uphill.', '', -70],
  [3, 5, 5, 5, 'Sample review: no leaks in the rain.', 'Friendly and on time.', -15],
  [8, 1, 5, 5, 'Sample review: kept our fridge cold for two nights.', '', -55],
].map(([equipment_id, reviewer_id, equipment_rating, owner_rating, equipment_review, owner_review, n], i) => ({
  id: i + 1, equipment_id, reviewer_id, equipment_rating, owner_rating, equipment_review, owner_review, created_at: moment(n),
}))

export const bookings = [
  // item, renter, first day, last day, status, paid to the owner
  [3, 5, 6, 8, 'pending', false],
  [4, 5, 12, 15, 'confirmed', false],
  [3, 5, -18, -15, 'completed', true],
  [2, 1, 4, 6, 'confirmed', false],
  [8, 1, -12, -9, 'completed', true],
].map(([equipment_id, renter_id, from, to, status, owner_paid], i) => ({
  id: i + 1, equipment_id, renter_id, start_date: day(from), end_date: day(to), status, owner_paid, reviewed: i === 2, created_at: moment(from - 3),
}))

export const messages = [
  [3, 5, 1, 'Hi! Is the tent free next weekend? This is a sample message.', -0.2, false],
  [2, 1, 2, 'Hi Maya, is the pump easy to use?', -2.1, true],
  [2, 2, 1, 'Very! I will show you at pickup. It takes about five minutes.', -2, true],
].map(([equipment_id, sender_id, receiver_id, message, ago, is_read], i) => ({
  id: i + 1, equipment_id, sender_id, receiver_id, message, is_read, created_at: new Date(Date.now() + ago * 864e5).toISOString(),
}))

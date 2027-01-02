import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { X } from 'lucide-react'
import PlaceInput from './PlaceInput'
import { AgreementChecks, DocumentText } from './Agreement'
import { answerTo, useAgreements } from '../lib/agreements'
import { equipmentAPI } from '../lib/api'
import { errorText, feeFor, feeText, money } from '../lib/bookings'
import { categories, categoryName, CONDITIONS } from '../lib/categories'
import { uploadPhotos } from '../lib/photos'

const MAX_PHOTOS = 5
const MIN_SUGGESTED = 10 // below this, the smallest fee takes most of a one-day rental
const ID_CHECK_ABOVE = 500 // same as IDENTITY_CHECK_ABOVE on the server
const FIELDS = ['name', 'description', 'category', 'daily_price', 'weekly_price', 'monthly_price', 'capacity_spec', 'condition', 'whats_included', 'location', 'pickup_address', 'security_deposit']

/** Add a listing, or edit `item` */
export default function EquipmentForm({ item, fee, onClose, onSaved }) {
  const [form, setForm] = useState(() => Object.fromEntries(FIELDS.map((name) => [name, item?.[name] || (name === 'category' ? 'bikes' : name === 'security_deposit' && item ? 0 : '')])))
  // Photos already on the listing have only a url, new ones have a file too. The first is the cover.
  const [photos, setPhotos] = useState(() => (item?.image_urls || []).map((url) => ({ url })))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [checks, setChecks] = useState({})
  const promises = useAgreements().listing // empty while agreements are off
  const previews = useRef([])
  const [guide, setGuide] = useState({})
  const [worth, setWorth] = useState('') // only used here, to suggest prices

  useEffect(() => {
    let active = true
    equipmentAPI.getPriceGuide(form.category).then(({ data }) => { if (active) setGuide(data) }).catch(() => { if (active) setGuide({}) })
    return () => { active = false }
  }, [form.category])

  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), [])

  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value })

  const addPhotos = (e) => {
    const files = Array.from(e.target.files)
    e.target.value = '' // so the same file can be chosen again
    setError(files.length + photos.length > MAX_PHOTOS ? `You can add up to ${MAX_PHOTOS} photos, so we kept the first ones.` : null)
    const added = files.slice(0, MAX_PHOTOS - photos.length).map((file) => ({ file, url: URL.createObjectURL(file) }))
    previews.current.push(...added.map(({ url }) => url))
    setPhotos([...photos, ...added])
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (photos.length === 0) {
      setError('Add at least one photo.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const files = photos.filter(({ file }) => file).map(({ file }) => file)
      const uploaded = files.length ? await uploadPhotos(files) : []
      const image_urls = photos.map(({ file, url }) => (file ? uploaded.shift() : url))
      await (item ? equipmentAPI.update(item.id, { ...form, image_urls }) : equipmentAPI.create({ ...form, image_urls, agreement: promises && answerTo(promises, checks) }))
      onSaved()
    } catch (err) {
      setError(err.name === 'InvalidStateError' || err.name === 'EncodingError'
        ? 'We could not read one of the photos. Please use a JPG or PNG picture.'
        : errorText(err, 'We could not save your listing. Please try again.'))
      setBusy(false)
    }
  }

  const suggested = [0.03, 0.04, 0.05].map((share) => Math.max(MIN_SUGGESTED, Math.round(worth * share)))

  const price = (name, label, required) => (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} type="number" inputMode="decimal" min={required ? '1' : '0'} step="0.01" required={required} value={form[name]} onChange={set(name)} />
    </div>
  )

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{item ? 'Edit Listing' : 'List New Equipment'}</DialogTitle>
          <DialogDescription>Listing is free. Clear photos and honest details get the most requests.</DialogDescription>
        </DialogHeader>
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Outdoor gear only.</strong> No cars, trucks, motorcycles, ATVs, motorboats or other motor vehicles, no household appliances, no weapons, and no climbing, scuba or avalanche gear.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="equipment_images">Photos ({photos.length} of {MAX_PHOTOS})</Label>
            {photos.length > 0 && (
              <ul className="my-2 grid grid-cols-3 sm:grid-cols-5 gap-2">
                {photos.map((photo, index) => (
                  <li key={photo.url} className="relative aspect-square rounded-lg overflow-hidden border">
                    <img src={photo.url} alt={`Photo ${index + 1}`} className="w-full h-full object-cover" />
                    <button type="button" aria-label={`Remove photo ${index + 1}`} className="absolute top-1 right-1 rounded-full bg-black/70 p-1 text-white"
                      onClick={() => setPhotos(photos.filter((other) => other !== photo))}><X className="h-4 w-4" /></button>
                    {index === 0
                      ? <span className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-center text-xs text-white">Cover</span>
                      : <button type="button" className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-xs text-white underline"
                          onClick={() => setPhotos([photo, ...photos.filter((other) => other !== photo)])}>Make cover</button>}
                  </li>
                ))}
              </ul>
            )}
            {photos.length < MAX_PHOTOS && <Input id="equipment_images" type="file" accept="image/*" multiple className="cursor-pointer" onChange={addPhotos} />}
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="name">Name</Label>
              <Input id="name" required maxLength={120} placeholder="Two-person kayak with paddles" value={form.name} onChange={set('name')} />
            </div>
            <div>
              <Label htmlFor="category">Category</Label>
              <select id="category" className="w-full h-10 md:h-9 px-3 border border-input rounded-md bg-white text-base md:text-sm" value={form.category} onChange={set('category')}>
                {categories.filter(({ id }) => id !== 'all').map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" required rows={4} placeholder="What it is good for, who it suits, and anything a renter should know" value={form.description} onChange={set('description')} />
          </div>
          <div>
            <Label htmlFor="capacity_spec">Size and specs (optional)</Label>
            <Input id="capacity_spec" maxLength={500} placeholder="1000Wh battery, or fits riders 5'4&quot; to 5'10&quot;" value={form.capacity_spec} onChange={set('capacity_spec')} />
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="condition">Condition</Label>
              <select id="condition" required className="w-full h-10 md:h-9 px-3 border border-input rounded-md bg-white text-base md:text-sm" value={form.condition} onChange={set('condition')}>
                <option value="">Choose one</option>
                {Object.entries(CONDITIONS).map(([id, [name, text]]) => <option key={id} value={id}>{name}: {text}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="whats_included">What&apos;s included (one thing on each line)</Label>
              <Textarea id="whats_included" rows={3} maxLength={1000} placeholder={'Two paddles\nTwo life jackets, adult medium\nRoof straps'} value={form.whats_included} onChange={set('whats_included')} />
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="location">City and state</Label>
              <PlaceInput id="location" required maxLength={255} placeholder="San Diego, CA" value={form.location} onChange={(location) => setForm({ ...form, location })} />
            </div>
            <div>
              <Label htmlFor="pickup_address">Pickup address</Label>
              <Input id="pickup_address" maxLength={255} value={form.pickup_address} onChange={set('pickup_address')} />
              <p className="text-xs text-muted-foreground mt-1">Private. Only renters you accepted, and who paid, see it.</p>
            </div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-sm text-emerald-900">
            <Label htmlFor="worth">Not sure what to charge? What would it sell for today, used? ($)</Label>
            <div className="flex flex-wrap items-center gap-3">
              <Input id="worth" type="number" inputMode="decimal" min="0" step="1" className="w-32 bg-white" value={worth} onChange={(e) => setWorth(e.target.value)} />
              {worth > 0 && (
                <Button type="button" size="sm" variant="outline" onClick={() => setForm({ ...form, daily_price: String(suggested[1]), security_deposit: String(Math.round(worth)) })}>
                  Use ${suggested[1]} a day and a ${Math.round(worth).toLocaleString('en-US')} damage limit
                </Button>
              )}
            </div>
            <p>
              {worth > 0
                ? `We suggest $${suggested[0]} to $${suggested[2]} a day, and a damage limit of what it is worth.${worth > ID_CHECK_ABOVE ? ` With a limit over $${ID_CHECK_ABOVE}, renters have to verify their ID first.` : ''}`
                : 'We use this to suggest a price and a damage limit. We do not save it or show it to anyone.'}
              {guide.count && ` Typical ${categoryName(form.category)} listings here are ${money(guide.low)} to ${money(guide.high)} a day.`}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {price('daily_price', 'Price per day ($)', true)}
            {price('weekly_price', 'Per week (optional)')}
            {price('monthly_price', 'Per month (optional)')}
          </div>
          {form.daily_price > 0 && fee !== null && (
            <p className="text-sm">
              {[1, 3].map((days) => [days, form.daily_price * days]).map(([days, total]) => `For ${days} ${days === 1 ? 'day' : 'days'} you receive ${money(total - feeFor(total, fee))}`).join('. ')}, after {feeText(fee)}.
            </p>
          )}
          <div>
            <Label htmlFor="security_deposit">Damage limit ($)</Label>
            <Input id="security_deposit" type="number" inputMode="decimal" min="0" step="0.01" required placeholder="What it is worth today" value={form.security_deposit} onChange={set('security_deposit')} />
            <p className="text-xs text-muted-foreground mt-1">The most a renter&apos;s card can be charged if your item is damaged, lost or not returned. Renters do not pay it up front. Enter 0 if you do not want to be able to claim.</p>
          </div>
          {!item && promises && (
            <div className="rounded-lg border p-4 space-y-3">
              <p className="font-semibold">{promises.title}</p>
              <DocumentText text={promises.body} />
              <AgreementChecks document={promises} checks={checks} onChange={setChecks} />
            </div>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1 bg-emerald-600 hover:bg-emerald-700" disabled={busy}>{busy ? 'Saving...' : item ? 'Save Changes' : 'List Equipment'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

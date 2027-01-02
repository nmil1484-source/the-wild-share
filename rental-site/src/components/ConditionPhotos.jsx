import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Camera, X } from 'lucide-react'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.jsx'
import { addConditionPhotos } from '../lib/photos'
import { errorText } from '../lib/bookings'

const MAX_AT_ONCE = 5
const STAGES = [['pickup', 'At pickup'], ['return', 'At return']]

/** Both sets side by side, with who added each photo and when */
export function ConditionPhotos({ booking }) {
  const photos = booking.condition_photos || []
  if (photos.length === 0) return null
  return (
    <div className="grid grid-cols-2 gap-4 pt-2">
      {STAGES.map(([stage, title]) => {
        const some = photos.filter((photo) => photo.stage === stage)
        return (
          <div key={stage}>
            <p className="text-sm font-semibold mb-1">{title}</p>
            {some.length === 0 && <p className="text-xs text-muted-foreground">No photos yet</p>}
            <ul className="flex flex-wrap gap-2">
              {some.map((photo) => {
                const added = `${photo.by === 'owner' ? 'Owner' : 'Renter'}, ${format(parseISO(photo.created_at), 'MMM d, h:mm a')}`
                return (
                  <li key={photo.id} className="w-20 text-xs text-muted-foreground">
                    <a href={photo.url} target="_blank" rel="noreferrer">
                      <img src={photo.url} alt={`${title}. ${added}`} loading="lazy" className="h-20 w-20 rounded-md border object-cover" />
                    </a>
                    {added}
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

/** Choose up to five photos. `files` is the list of chosen ones. */
export function PhotoPicker({ id, label, files, onChange }) {
  const [urls, setUrls] = useState([])
  useEffect(() => {
    const made = files.map((file) => URL.createObjectURL(file))
    setUrls(made)
    return () => made.forEach((url) => URL.revokeObjectURL(url))
  }, [files])

  return (
    <div>
      <p className="text-sm font-medium">{label} ({files.length} of {MAX_AT_ONCE})</p>
      {urls.length > 0 && (
        <ul className="grid grid-cols-5 gap-2 my-2">
          {urls.map((url, index) => (
            <li key={url} className="relative aspect-square rounded-md overflow-hidden border">
              <img src={url} alt={`Photo ${index + 1}`} className="w-full h-full object-cover" />
              <button type="button" aria-label={`Remove photo ${index + 1}`} className="absolute top-0.5 right-0.5 rounded-full bg-black/70 p-1 text-white"
                onClick={() => onChange(files.filter((_, other) => other !== index))}><X className="h-3 w-3" /></button>
            </li>
          ))}
        </ul>
      )}
      {files.length < MAX_AT_ONCE && (
        <label className="mt-1 flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-emerald-300 bg-emerald-50 p-4 text-sm font-medium text-emerald-900 hover:bg-emerald-100 focus-within:ring-2 focus-within:ring-emerald-600">
          <Camera className="h-6 w-6" />
          {files.length ? 'Add more photos' : 'Take or choose photos'}
          <input id={id} type="file" accept="image/*" multiple className="sr-only" aria-label={label} onChange={(e) => {
            onChange([...files, ...e.target.files].slice(0, MAX_AT_ONCE))
            e.target.value = ''
          }} />
        </label>
      )}
    </div>
  )
}

const TEXT = {
  pickup: {
    owner: 'Show every side, and any marks it already has. Without these you cannot mark it as picked up or claim damage later.',
    renter: 'Show every side, and any marks it already has. They protect you if the owner reports damage later.',
  },
  return: {
    owner: 'Show every side again. You need these to claim damage.',
    renter: 'Show every side as you hand it back. They protect you if the owner reports damage later.',
  },
}

/**
 * Add photos at pickup or return. `onDone` runs after they are saved. Pass `submit` to name the button, and
 * `skip` for a button that goes on without photos.
 */
export function ConditionPhotosDialog({ booking, stage, role, submit = 'Save Photos', skip, onClose, onDone }) {
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  // Saved earlier, when only the step after saving was left to do
  const saved = submit !== 'Save Photos' && (booking.condition_photos || []).some((photo) => photo.stage === stage && photo.by === role)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (files.length === 0 && !saved) {
      setError('Add at least one photo.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (files.length) await addConditionPhotos(booking.id, stage, files)
    } catch (err) {
      setError(err instanceof DOMException
        ? 'We could not read one of the photos. Please use a JPG or PNG picture.'
        : errorText(err, 'We could not save your photos. Please try again.'))
      setBusy(false)
      return
    }
    onDone()
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{stage === 'pickup' ? 'Photos at Pickup' : 'Photos at Return'}</DialogTitle>
          <DialogDescription>{TEXT[stage][role]}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <PhotoPicker id="condition_photos" label={saved ? 'Add more photos' : 'Photos'} files={files} onChange={setFiles} />
          <p className="text-xs text-muted-foreground">You both see these photos, with the time they were added. Nobody can change or delete them.</p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-col gap-2">
            <Button type="submit" disabled={busy}>{busy ? 'Saving...' : submit}</Button>
            {skip && <Button type="button" variant="outline" disabled={busy} onClick={skip.run}>{skip.label}</Button>}
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Not Now</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

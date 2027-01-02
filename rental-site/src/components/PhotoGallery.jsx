import { useState, useEffect } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog.jsx'
import { ChevronLeft, ChevronRight, Mountain } from 'lucide-react'

function Viewer({ photos, name, index, setIndex }) {
  const move = (step) => setIndex((index + step + photos.length) % photos.length)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') move(-1)
      if (e.key === 'ArrowRight') move(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const arrow = 'absolute top-1/2 -translate-y-1/2 rounded-full bg-black/60 hover:bg-black/80 p-3 text-white'
  return (
    <Dialog open onOpenChange={() => setIndex(null)}>
      <DialogContent className="sm:max-w-5xl bg-black border-black text-white p-2 pt-12">
        <DialogTitle className="sr-only">Photos of {name}</DialogTitle>
        <DialogDescription className="sr-only">Use the arrow keys to see the other photos.</DialogDescription>
        <div className="relative">
          <img src={photos[index]} alt={`${name}, photo ${index + 1}`} className="w-full h-[70vh] object-contain" />
          {photos.length > 1 && (
            <>
              <button aria-label="Previous photo" onClick={() => move(-1)} className={`${arrow} left-2`}><ChevronLeft className="h-5 w-5" /></button>
              <button aria-label="Next photo" onClick={() => move(1)} className={`${arrow} right-2`}><ChevronRight className="h-5 w-5" /></button>
            </>
          )}
        </div>
        <p className="text-center text-sm">{index + 1} of {photos.length}</p>
      </DialogContent>
    </Dialog>
  )
}

/** Shimmers until the photo is there, and says so if it can't load */
function Photo({ src, alt }) {
  const [state, setState] = useState('loading')
  if (state === 'failed') return <span className="flex h-full items-center justify-center p-4 text-sm text-slate-600">This photo did not load</span>
  return (
    <span className={`block h-full ${state === 'loading' ? 'animate-pulse bg-slate-300' : ''}`}>
      <img src={src} alt={alt} onLoad={() => setState('shown')} onError={() => setState('failed')}
        className={`w-full h-full object-cover hover:opacity-90 transition-opacity ${state === 'loading' ? 'opacity-0' : ''}`} />
    </span>
  )
}

// Desktop grid of up to five photos, first one large
const LAYOUTS = {
  1: 'md:grid-cols-1',
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3 md:grid-rows-2 [&>*:first-child]:col-span-2 [&>*:first-child]:row-span-2',
  4: 'md:grid-cols-4 md:grid-rows-2 [&>*:first-child]:col-span-2 [&>*:first-child]:row-span-2 [&>*:last-child]:col-span-2',
  5: 'md:grid-cols-4 md:grid-rows-2 [&>*:first-child]:col-span-2 [&>*:first-child]:row-span-2',
}

/** Swipe through on phones, a grid on larger screens. Any photo opens full size. */
export default function PhotoGallery({ photos, name }) {
  const [index, setIndex] = useState(null)
  const [current, setCurrent] = useState(0)

  if (photos.length === 0) {
    return (
      <div className="h-56 md:h-80 rounded-xl bg-slate-200 flex flex-col items-center justify-center text-slate-500">
        <Mountain className="h-16 w-16 text-slate-400" />
        <p className="text-sm">No photos yet</p>
      </div>
    )
  }

  const shown = photos.slice(0, 5)
  return (
    <div className="relative">
      <div
        className={`flex overflow-x-auto snap-x snap-mandatory rounded-xl h-72 md:h-[26rem] md:grid md:gap-2 md:overflow-hidden [scrollbar-width:none] ${LAYOUTS[shown.length]}`}
        onScroll={(e) => setCurrent(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
      >
        {shown.map((photo, i) => (
          <button key={photo} onClick={() => setIndex(i)} aria-label={`Open photo ${i + 1} of ${photos.length}`}
            className="shrink-0 w-full h-full min-h-0 snap-center bg-slate-200 overflow-hidden">
            <Photo src={photo} alt={`${name}, photo ${i + 1}`} />
          </button>
        ))}
      </div>
      {photos.length > 1 && (
        <>
          <span className="md:hidden absolute bottom-3 right-3 rounded-md bg-black/60 px-2 py-1 text-xs text-white">{current + 1} / {shown.length}</span>
          <button onClick={() => setIndex(0)} className="hidden md:block absolute bottom-3 right-3 rounded-md bg-white px-3 py-1.5 text-sm font-medium shadow">
            Show all {photos.length} photos
          </button>
        </>
      )}
      {index !== null && <Viewer photos={photos} name={name} index={index} setIndex={setIndex} />}
    </div>
  )
}

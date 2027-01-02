import { useEffect, useState } from 'react'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { onPopup } from '../lib/popups'

/** Shows what tell() and ask() send, one at a time */
export default function Popups() {
  const [waiting, setWaiting] = useState([])
  useEffect(() => onPopup((popup) => setWaiting((before) => [...before, popup])), [])

  const popup = waiting[0]
  if (!popup) return null
  const close = (answer) => {
    popup.resolve(answer)
    setWaiting((before) => before.filter((other) => other !== popup))
  }
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open) close(false) }}>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogTitle className="sr-only">{popup.yes ? 'Please confirm' : 'Message'}</AlertDialogTitle>
        <AlertDialogDescription className="text-base text-foreground [overflow-wrap:anywhere]">{popup.text}</AlertDialogDescription>
        <AlertDialogFooter>
          {popup.yes && <AlertDialogCancel>Go Back</AlertDialogCancel>}
          <AlertDialogAction className="bg-emerald-600 hover:bg-emerald-700" onClick={() => close(true)}>{popup.yes || 'OK'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

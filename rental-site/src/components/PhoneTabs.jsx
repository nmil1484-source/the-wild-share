import { CalendarDays, Heart, Mail, Search, User } from 'lucide-react'

const TABS = [
  ['browse', 'Browse', <Search key="icon" className="h-5 w-5" />], ['saved', 'Saved', <Heart key="icon" className="h-5 w-5" />], ['bookings', 'Bookings', <CalendarDays key="icon" className="h-5 w-5" />],
  ['messages', 'Messages', <Mail key="icon" className="h-5 w-5" />], ['profile', 'Account', <User key="icon" className="h-5 w-5" />],
]

/** The main pages, always within reach of a thumb. Hidden on larger screens, which have the top menu. */
export default function PhoneTabs({ view, unread, onChange }) {
  return (
    <nav aria-label="Main pages" className="md:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-white pb-[env(safe-area-inset-bottom)]">
      {TABS.map(([id, name, icon]) => (
        <button key={id} type="button" aria-current={view === id ? 'page' : undefined} onClick={() => onChange(id)}
          className={`relative flex h-14 flex-col items-center justify-center gap-1 text-xs ${view === id ? 'text-emerald-700 font-semibold' : 'text-slate-600'}`}>
          {icon}{name}
          {id === 'messages' && unread > 0 && (
            <span className="absolute top-1 left-1/2 ml-1 h-4 min-w-4 rounded-full bg-red-600 px-1 text-[10px] leading-4 text-white">{unread}<span className="sr-only"> unread</span></span>
          )}
        </button>
      ))}
    </nav>
  )
}

import { useState, useEffect } from 'react'
import { Flag, Shield, User } from 'lucide-react'
import EquipmentCard from './EquipmentCard'
import Reviews from './Reviews'
import { Rating } from './Stars'
import { usersAPI } from '../lib/api'

/** An owner's public page */
export default function ProfilePage({ userId, viewerId, onOpen, onReport }) {
  const [person, setPerson] = useState(null)
  const [problem, setProblem] = useState(null)

  useEffect(() => {
    usersAPI.getProfile(userId).then(({ data }) => setPerson(data)).catch((err) => {
      setProblem(err.response?.status === 404 ? 'This profile is not available.' : 'We could not load this profile. Please try again.')
    })
  }, [userId])

  useEffect(() => {
    if (!person) return
    const before = document.title
    document.title = `${person.name} | The Wild Share`
    return () => { document.title = before }
  }, [person])

  if (problem) return <p role="alert" className="text-center py-12 text-muted-foreground">{problem}</p>
  if (!person) return <p className="text-center py-12 text-muted-foreground">Loading...</p>

  const place = [person.city, person.state].filter(Boolean).join(', ')
  return (
    <div className="max-w-6xl mx-auto space-y-10">
      <section className="flex flex-col sm:flex-row gap-6">
        {person.profile_image_url ? (
          <img src={person.profile_image_url} alt="" className="h-28 w-28 rounded-full object-cover" />
        ) : (
          <div className="h-28 w-28 shrink-0 rounded-full bg-slate-200 flex items-center justify-center"><User className="h-12 w-12 text-slate-500" /></div>
        )}
        <div className="space-y-2 min-w-0">
          <h2 className="text-3xl font-bold">{person.name}</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <Rating value={person.average_rating} count={person.review_count} />
            {place && <span>📍 {place}</span>}
            {person.member_since && <span>Member since {new Date(person.member_since).getFullYear()}</span>}
            {person.rentals_completed > 0 && <span>{person.rentals_completed} {person.rentals_completed === 1 ? 'rental' : 'rentals'} completed</span>}
            {person.is_identity_verified && <span className="flex items-center gap-1"><Shield className="h-4 w-4 text-emerald-600" />Identity verified</span>}
          </div>
          {person.bio && <p className="whitespace-pre-line break-words max-w-2xl">{person.bio}</p>}
        </div>
      </section>
      <section>
        <h3 className="text-xl font-semibold mb-4">Gear from {person.name} ({person.listings.length})</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {person.listings.map((item) => <EquipmentCard key={item.id} item={item} onOpen={onOpen} />)}
        </div>
      </section>
      <section>
        <h3 className="text-xl font-semibold mb-4">Reviews from renters</h3>
        <Reviews reviews={person.reviews} about="owner" />
      </section>
      {viewerId !== userId && (
        <button className="flex items-center gap-1 text-sm text-muted-foreground underline" onClick={() => onReport({ user_id: userId, name: person.name })}><Flag className="h-4 w-4" />Report this person</button>
      )}
    </div>
  )
}

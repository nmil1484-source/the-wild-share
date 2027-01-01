import { useEffect, useId, useState } from 'react'
import { Input } from '@/components/ui/input.jsx'
import { placesAPI } from '../lib/api'

/** A text box that suggests US towns. Anything else can still be typed. */
export default function PlaceInput({ value, onChange, ...props }) {
  const [places, setPlaces] = useState([])
  const listId = useId()

  useEffect(() => {
    if (value.trim().length < 2) return
    let current = true
    const timer = setTimeout(() => {
      placesAPI.suggest(value).then(({ data }) => { if (current) setPlaces(data.places) }).catch(() => {})
    }, 200)
    return () => { current = false; clearTimeout(timer) }
  }, [value])

  return (
    <>
      <Input {...props} list={listId} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id={listId}>{places.filter((place) => place !== value).map((place) => <option key={place} value={place} />)}</datalist>
    </>
  )
}

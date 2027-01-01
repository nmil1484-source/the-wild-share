import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button.jsx'
import EquipmentCard from './EquipmentCard'
import { savedAPI } from '../lib/api'

export default function SavedPage({ onOpen, onBrowse }) {
  const [items, setItems] = useState(null)
  const [problem, setProblem] = useState(false)

  useEffect(() => {
    savedAPI.getAll().then(({ data }) => setItems(data)).catch(() => setProblem(true))
  }, [])

  return (
    <>
      <h2 className="text-3xl font-bold mb-6">Saved</h2>
      {problem && <p role="alert" className="text-destructive">We could not load your saved items. Please try again.</p>}
      {!items && !problem && <p className="text-center py-12 text-muted-foreground">Loading...</p>}
      {items?.length === 0 && (
        <div className="text-center py-12 space-y-4">
          <p className="text-muted-foreground">Nothing saved yet. Press the heart on a listing to keep it here.</p>
          <Button variant="outline" onClick={onBrowse}>Browse Equipment</Button>
        </div>
      )}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {items?.map((item) => <EquipmentCard key={item.id} item={item} onOpen={onOpen} />)}
      </div>
    </>
  )
}

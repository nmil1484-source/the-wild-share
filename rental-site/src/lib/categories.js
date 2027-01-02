import { Mountain, Zap, Tent, Bike, Backpack, Droplet } from 'lucide-react'

export const categories = [
  { id: 'all', name: 'All Equipment', icon: Mountain },
  { id: 'bikes', name: 'Bikes & Racks', icon: Bike },
  { id: 'water', name: 'Water Sports', icon: Droplet },
  { id: 'camping', name: 'Camping', icon: Tent },
  { id: 'power', name: 'Power & Solar', icon: Zap },
  { id: 'gear', name: 'Gear & Accessories', icon: Backpack }
]

// Same keys as Equipment.CONDITIONS on the server
export const CONDITIONS = {
  like_new: ['Like new', 'hardly any marks, and everything works'],
  good: ['Good', 'some signs of use, and everything works'],
  well_used: ['Well used', 'clear wear, and everything works'],
}

export const categoryName = (id) => categories.find((category) => category.id === id)?.name

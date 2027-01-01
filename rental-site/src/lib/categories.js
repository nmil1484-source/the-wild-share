import { Mountain, Zap, Tent, Bike, Backpack, Droplet } from 'lucide-react'

export const categories = [
  { id: 'all', name: 'All Equipment', icon: Mountain },
  { id: 'bikes', name: 'Bikes & Racks', icon: Bike },
  { id: 'water', name: 'Water Sports', icon: Droplet },
  { id: 'camping', name: 'Camping', icon: Tent },
  { id: 'power', name: 'Power & Solar', icon: Zap },
  { id: 'gear', name: 'Gear & Accessories', icon: Backpack }
]

export const categoryName = (id) => categories.find((category) => category.id === id)?.name

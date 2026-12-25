import { Suspense } from 'react'
import LinkedLogins from '@/components/obitelj/LinkedLogins'

export const metadata = { title: 'Moj račun' }

export default function RacunPage() {
  return <Suspense><LinkedLogins /></Suspense>
}

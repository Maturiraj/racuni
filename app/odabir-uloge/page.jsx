import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { isParentLinkingV2Enabled } from '@/lib/config/featureFlags'
import RolePicker from '@/components/obitelj/RolePicker'

export const metadata = { title: 'Odaberi ulogu' }

export default function OdabirUlogePage() {
  if (!isParentLinkingV2Enabled()) notFound()
  return <Suspense><RolePicker /></Suspense>
}

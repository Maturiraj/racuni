import { notFound } from 'next/navigation'
import { isParentLinkingV2Enabled } from '@/lib/config/featureFlags'
import FamilyManager from '@/components/obitelj/FamilyManager'
import { Screen } from '@/components/obitelj/ui'

export const metadata = { title: 'Obiteljski račun' }

export default function ObiteljPage() {
  if (!isParentLinkingV2Enabled()) notFound()
  return <Screen title="Obiteljski račun"><FamilyManager /></Screen>
}

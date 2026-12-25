import { notFound } from 'next/navigation'
import { isParentLinkingV2Enabled } from '@/lib/config/featureFlags'
import InviteResponse from '@/components/obitelj/InviteResponse'

// Token je u putanji: ne šalji ga trećima kroz Referer i ne indeksiraj.
export const metadata = {
  title: 'Poziv u obiteljski račun',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default async function PozivPage({ params }) {
  if (!isParentLinkingV2Enabled()) notFound()
  const { token } = await params
  return <InviteResponse token={token} />
}

import { describe, expect, it } from 'vitest'
import { enabledProviders, oauthOptions } from '@/lib/auth/providers'

describe('Načini prijave', () => {
  it('bez postavki zadržava Google', () => {
    expect(enabledProviders('').map(p => p.id)).toEqual(['google'])
  })
  it('prikazuje samo podržane odabrane račune i ne ponavlja gumbe', () => {
    expect(enabledProviders('GOOGLE,facebook,discord, azure,google,unknown').map(p => p.id))
      .toEqual(['google','facebook','discord','azure'])
    expect(enabledProviders('none')).toEqual([])
  })
  it.each(['google', 'facebook', 'discord', 'azure'])('čuva povratak i ulogu za %s', id => {
    const redirectTo = 'https://maturiraj.vercel.app/auth/callback?redirect=%2Fdashboard&uloga=parent'
    expect(oauthOptions(id, redirectTo)).toEqual(id === 'azure' ? { redirectTo, scopes: 'email' } : { redirectTo })
  })
})

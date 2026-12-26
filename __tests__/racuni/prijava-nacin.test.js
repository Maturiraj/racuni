import { describe, expect, it } from 'vitest'
import { prijavaNacin } from '@/lib/auth/prijavaNacin'

const nacin = query => prijavaNacin(new URLSearchParams(query))

describe('/prijava?nacin=', () => {
  it('»registracija« otvara Registraciju, uz povratnu adresu ili bez nje', () => {
    expect(nacin('nacin=registracija')).toBe('register')
    expect(nacin('nacin=registracija&redirect=%2Fdiscere')).toBe('register')
  })

  it.each(['', 'nacin=', 'nacin=prijava', 'nacin=register', 'nacin=Registracija', 'nacin=x&nacin=registracija', 'redirect=%2F%3Fnacin%3Dregistracija'])(
    '%j otvara Prijavu', query => { expect(nacin(query)).toBe('login') })
})

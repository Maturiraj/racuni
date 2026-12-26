/** »/prijava?nacin=registracija« otvara Registraciju; sve ostalo otvara Prijavu. */
export function prijavaNacin(params) {
  return params.get('nacin') === 'registracija' ? 'register' : 'login'
}

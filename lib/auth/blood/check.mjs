import { check, literal, print } from './check-port.mjs';
await check('prijava.blood', 'prijava', ref => {
  const queries = ['', '?nacin=registracija', '?nacin=login', '?nacin=Registracija',
    '?nacin=registracija&nacin=login', '?nacin=login&nacin=registracija', '?nacin=%72egistracija', '?nacin=registracija+'];
  return queries.map(query => {
    const params = new URLSearchParams(query);
    return { code: print(`prijava_nacin(${literal(params.get('nacin') ?? '')})`), expected: ref.prijavaNacin(params) };
  });
});

/**
 * Razvojni bypass po emailu. U produkciji uvijek isključen: Pro i admin dolaze
 * isključivo iz baze. Prazna varijabla ne smije se poklopiti s korisnikom bez
 * emaila (undefined === undefined).
 */
export function isDevBypass(email, allowed = process.env.NEXT_PUBLIC_DEV_BYPASS_EMAIL) {
  return process.env.NODE_ENV !== 'production' && !!allowed && !!email && email === allowed
}

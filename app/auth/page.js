import { redirect } from 'next/navigation'

// Stara stranica prijave; jedina prijava je /prijava.
export default function AuthPage() {
  redirect('/prijava')
}

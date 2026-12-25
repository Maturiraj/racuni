// Pozivi obiteljskog API-ja iz preglednika. Baca Error s .code i .status.
export async function familyFetch(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw Object.assign(new Error(json.error || 'Greška. Pokušaj ponovno.'), { code: json.code, status: res.status })
  }
  return json.data
}

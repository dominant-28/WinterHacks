export async function api(path, body) {
  const isFile = body instanceof FormData;
  const res = await fetch(`/api${path}`, body && {
    method: 'POST',
    headers: isFile ? undefined : { 'Content-Type': 'application/json' },
    body: isFile ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not reach the server. Try again.');
  return data;
}

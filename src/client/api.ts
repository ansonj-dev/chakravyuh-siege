export async function api<T>(path: string, body?: unknown): Promise<T> {
  try {
    const res =
      body === undefined
        ? await fetch(path)
        : await fetch(path, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          });
    return (await res.json()) as T;
  } catch {
    return { ok: false, error: 'Network hiccup. Try again.' } as T;
  }
}

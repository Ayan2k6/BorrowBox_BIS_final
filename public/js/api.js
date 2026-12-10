export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...options.headers },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch { throw new Error('network_error'); }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'server_error');
  return data;
}

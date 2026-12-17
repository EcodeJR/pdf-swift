let token = '';
let onExpired = () => {};
export function configureSession(value, expire) { token = value; onExpired = expire || (() => {}); }
export const apiBase = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
export async function api(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  const abort = () => controller.abort();
  if (options.signal?.aborted) controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch(apiBase + '/admin' + path, { ...options, signal: controller.signal,
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && path !== '/login') onExpired();
    if (!response.ok) throw new Error(data.message || `Request failed (${response.status}).`);
    return data;
  } catch (error) {
    if (error.name === 'AbortError' && !options.signal?.aborted) throw new Error('The request timed out. Please retry.');
    if (error instanceof TypeError) throw new Error('Could not reach the server. Check your connection and the admin API URL.');
    throw error;
  } finally { clearTimeout(timeout); options.signal?.removeEventListener('abort', abort); }
}

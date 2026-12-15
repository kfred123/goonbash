export interface BackendEnvironment {
  VITE_BACKEND_HTTP_URL?: string;
  VITE_BACKEND_WS_URL?: string;
}

interface BrowserLocation {
  protocol: string;
  hostname: string;
}

function secureEndpoint(value: string | undefined, protocol: 'https:' | 'wss:', label: string): string {
  if (!value?.trim()) throw new Error(`Android build requires ${label}`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be an absolute ${protocol} URL`);
  }
  const host = url.hostname.toLowerCase();
  const loopback = host === 'localhost' || host.endsWith('.localhost') ||
    host === '0.0.0.0' || host === '[::]' || host === '[::1]' ||
    /^127\./.test(host) || /^\[::ffff:(7f[0-9a-f]{2}:|127\.)/i.test(host);
  if (url.protocol !== protocol || loopback || url.username || url.password || url.search || url.hash) {
    throw new Error(`${label} must use ${protocol} with a device-accessible host and no credentials, query or fragment`);
  }
  return url.toString().replace(/\/+$/, '');
}

export function resolveBackendEndpoints(
  env: BackendEnvironment,
  location: BrowserLocation,
  android = false
): { http: string; ws: string } {
  if (android) {
    return {
      http: secureEndpoint(env.VITE_BACKEND_HTTP_URL, 'https:', 'VITE_BACKEND_HTTP_URL'),
      ws: secureEndpoint(env.VITE_BACKEND_WS_URL, 'wss:', 'VITE_BACKEND_WS_URL')
    };
  }
  return {
    http: env.VITE_BACKEND_HTTP_URL || `${location.protocol}//${location.hostname}:2567`,
    ws: env.VITE_BACKEND_WS_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:2567`
  };
}

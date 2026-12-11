import { defineConfig, loadEnv } from 'vite';
import { resolveBackendEndpoints } from './src/backendEndpoints';

export default defineConfig(({ mode }) => {
  if (mode === 'android') {
    const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
    resolveBackendEndpoints(env, { protocol: 'https:', hostname: 'localhost' }, true);
  }
  return mode === 'android' ? { build: { target: 'chrome74' } } : {};
});

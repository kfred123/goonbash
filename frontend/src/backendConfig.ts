import { Capacitor } from '@capacitor/core';
import { resolveBackendEndpoints } from './backendEndpoints.js';

export const isAndroid = Capacitor.getPlatform() === 'android';
export const backendEndpoints = resolveBackendEndpoints(import.meta.env, window.location, isAndroid);

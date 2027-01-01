/**
 * Axios instance configured for backend API
 */

import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
    // Required by the backend for simulations. Other websites can't send it.
    'X-KubeLab-Request': '1',
  },
});

/** Turn any axios failure into an Error with a readable message and the HTTP status (0 = no reply). */
export function toApiError(error) {
  const status = error.response?.status ?? 0;
  const body = error.response?.data;
  let message = body?.error;
  if (!message) {
    if (error.code === 'ECONNABORTED') message = 'The backend took too long to answer. The action may still be running.';
    else if (!error.response) message = 'No response from the backend. Is your port-forward still running?';
    else if (status === 502 || status === 503 || status === 504) message = 'No backend pod is available right now. Wait for a replacement to become Ready.';
    else message = error.response.statusText || 'The request failed.';
  }
  return Object.assign(new Error(message), { status, data: body });
}

api.interceptors.response.use((response) => response, (error) => Promise.reject(toApiError(error)));

export default api;

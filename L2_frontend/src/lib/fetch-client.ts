// HTTP client for API calls to L3 Gateway
// This client should only call L3 Gateway endpoints, never directly to L4 services

const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:3001';

export interface FetchOptions extends RequestInit {
  params?: Record<string, string | number | boolean>;
}

/**
 * Fetches data from the L3 Gateway API.
 * 
 * @param endpoint - API endpoint (e.g., '/api/dashboards')
 * @param options - Fetch options including params for query string
 * @returns Promise with response data
 */
export async function fetchFromGateway<T>(
  endpoint: string,
  options: FetchOptions = {}
): Promise<T> {
  const { params, ...fetchOptions } = options;
  
  // Build URL with query parameters
  const url = new URL(endpoint, GATEWAY_URL);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.append(key, String(value));
    });
  }

  const response = await fetch(url.toString(), {
    ...fetchOptions,
    headers: {
      'Content-Type': 'application/json',
      ...fetchOptions.headers,
    },
    credentials: 'include', // Include cookies for authentication
  });

  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.json().catch(() => null);
      if (body && typeof body === 'object') {
        const err = typeof body.error === 'string' ? body.error : '';
        const msg = typeof body.message === 'string' ? body.message : '';
        const d = typeof body.detail === 'string' ? body.detail : '';
        detail = [err, msg, d].filter(Boolean).join(' — ') || '';
      }
    } catch {
      // ignore
    }
    const message = detail
      ? `API request failed: ${response.status} ${response.statusText} - ${detail}`
      : `API request failed: ${response.status} ${response.statusText}`;
    throw new Error(message);
  }

  // 204 No Content (and 205) have no body
  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }
  return response.json();
}

/**
 * Fetches from the L3 Gateway API without sending credentials (for public endpoints).
 * Use for onboarding and other unauthenticated endpoints.
 */
export async function fetchFromGatewayPublic<T>(
  endpoint: string,
  options: FetchOptions = {}
): Promise<T> {
  const { params, ...fetchOptions } = options;

  const url = new URL(endpoint, GATEWAY_URL);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.append(key, String(value));
    });
  }

  const response = await fetch(url.toString(), {
    ...fetchOptions,
    headers: {
      'Content-Type': 'application/json',
      ...fetchOptions.headers,
    },
    credentials: 'omit',
  });

  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.json().catch(() => null);
      if (body && typeof body === 'object') {
        const err = typeof body.error === 'string' ? body.error : '';
        const msg = typeof body.message === 'string' ? body.message : '';
        const d = typeof body.detail === 'string' ? body.detail : '';
        detail = [err, msg, d].filter(Boolean).join(' — ') || '';
      }
    } catch {
      // ignore
    }
    const message = detail
      ? `API request failed: ${response.status} ${response.statusText} - ${detail}`
      : `API request failed: ${response.status} ${response.statusText}`;
    throw new Error(message);
  }

  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }
  return response.json();
}

/**
 * Makes a multipart/form-data POST request without credentials (for public endpoints).
 */
export async function postFormToGatewayPublic<T>(
  endpoint: string,
  formData: FormData,
  options: Omit<FetchOptions, 'method' | 'body'> = {}
): Promise<T> {
  const { params, ...fetchOptions } = options;

  const url = new URL(endpoint, GATEWAY_URL);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.append(key, String(value));
    });
  }

  const response = await fetch(url.toString(), {
    ...fetchOptions,
    method: 'POST',
    headers: {
      ...fetchOptions.headers,
    },
    body: formData,
    credentials: 'omit',
  });

  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.json().catch(() => null);
      if (body && typeof body === 'object') {
        const err = typeof body.error === 'string' ? body.error : '';
        const msg = typeof body.message === 'string' ? body.message : '';
        const d = typeof body.detail === 'string' ? body.detail : '';
        detail = [err, msg, d].filter(Boolean).join(' — ') || '';
      }
    } catch {
      // ignore
    }
    const message = detail
      ? `API request failed: ${response.status} ${response.statusText} - ${detail}`
      : `API request failed: ${response.status} ${response.statusText}`;
    throw new Error(message);
  }

  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }
  return response.json();
}

export interface PostFormWithProgressOptions extends Omit<FetchOptions, 'method' | 'body'> {
  onProgress?: (percent: number) => void;
}

/**
 * Makes a multipart/form-data POST request with upload progress reporting.
 * Uses XMLHttpRequest so we can report progress (fetch does not support upload progress).
 */
export function postFormToGatewayWithProgress<T>(
  endpoint: string,
  formData: FormData,
  options: PostFormWithProgressOptions = {}
): Promise<T> {
  const { params, onProgress, ...rest } = options;
  const url = new URL(endpoint, GATEWAY_URL);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.append(key, String(value));
    });
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url.toString());
    xhr.withCredentials = true;

    const headers = (rest.headers as Record<string, string>) || {};
    Object.entries(headers).forEach(([key, value]) => {
      xhr.setRequestHeader(key, value);
    });

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(percent);
      }
    });

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (xhr.status === 204 || xhr.status === 205) {
          resolve(undefined as T);
          return;
        }
        try {
          const json = JSON.parse(xhr.responseText) as T;
          resolve(json);
        } catch {
          reject(new Error('Invalid JSON response'));
        }
      } else {
        let detail = '';
        try {
          const body = JSON.parse(xhr.responseText || '{}');
          if (body?.error) detail = body.error;
          else if (body?.detail) detail = body.detail;
          else if (body?.message) detail = body.message;
        } catch {
          // ignore
        }
        const message = detail
          ? `API request failed: ${xhr.status} ${xhr.statusText} - ${detail}`
          : `API request failed: ${xhr.status} ${xhr.statusText}`;
        reject(new Error(message));
      }
    });

    xhr.addEventListener('error', () => {
      reject(new Error('Network error'));
    });
    xhr.addEventListener('abort', () => {
      reject(new Error('Request aborted'));
    });

    xhr.send(formData);
  });
}

/**
 * Makes a multipart/form-data POST request to the L3 Gateway API.
 * This is used for file uploads so the browser can stream file bytes
 * without base64 inflation in JSON payloads.
 */
export async function postFormToGateway<T>(
  endpoint: string,
  formData: FormData,
  options: Omit<FetchOptions, 'method' | 'body'> = {}
): Promise<T> {
  const { params, ...fetchOptions } = options;

  const url = new URL(endpoint, GATEWAY_URL);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.append(key, String(value));
    });
  }

  const response = await fetch(url.toString(), {
    ...fetchOptions,
    method: 'POST',
    // Intentionally do not set Content-Type for multipart.
    // Browser will set multipart boundary automatically.
    headers: {
      ...fetchOptions.headers,
    },
    body: formData,
    credentials: 'include',
  });

  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.json().catch(() => null);
      if (body && typeof body === 'object') {
        const err = typeof body.error === 'string' ? body.error : '';
        const msg = typeof body.message === 'string' ? body.message : '';
        const d = typeof body.detail === 'string' ? body.detail : '';
        detail = [err, msg, d].filter(Boolean).join(' — ') || '';
      }
    } catch {
      // ignore
    }
    const message = detail
      ? `API request failed: ${response.status} ${response.statusText} - ${detail}`
      : `API request failed: ${response.status} ${response.statusText}`;
    throw new Error(message);
  }

  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }
  return response.json();
}

/**
 * Makes a multipart/form-data PATCH request to the L3 Gateway API.
 */
export async function patchFormToGateway<T>(
  endpoint: string,
  formData: FormData,
  options: Omit<FetchOptions, 'method' | 'body'> = {}
): Promise<T> {
  const { params, ...fetchOptions } = options;

  const url = new URL(endpoint, GATEWAY_URL);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.append(key, String(value));
    });
  }

  const response = await fetch(url.toString(), {
    ...fetchOptions,
    method: 'PATCH',
    headers: {
      ...fetchOptions.headers,
    },
    body: formData,
    credentials: 'include',
  });

  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.json().catch(() => null);
      if (body && typeof body === 'object') {
        const err = typeof body.error === 'string' ? body.error : '';
        const msg = typeof body.message === 'string' ? body.message : '';
        const d = typeof body.detail === 'string' ? body.detail : '';
        detail = [err, msg, d].filter(Boolean).join(' — ') || '';
      }
    } catch {
      // ignore
    }
    const message = detail
      ? `API request failed: ${response.status} ${response.statusText} - ${detail}`
      : `API request failed: ${response.status} ${response.statusText}`;
    throw new Error(message);
  }

  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }
  return response.json();
}

/**
 * Makes a POST request to the L3 Gateway API.
 */
export async function postToGateway<T>(
  endpoint: string,
  data: unknown,
  options: Omit<FetchOptions, 'method' | 'body'> = {}
): Promise<T> {
  return fetchFromGateway<T>(endpoint, {
    ...options,
    method: 'POST',
    body: JSON.stringify(data),
  });
}

/**
 * Makes a PUT request to the L3 Gateway API.
 */
export async function putToGateway<T>(
  endpoint: string,
  data: unknown,
  options: Omit<FetchOptions, 'method' | 'body'> = {}
): Promise<T> {
  return fetchFromGateway<T>(endpoint, {
    ...options,
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

/**
 * Makes a PATCH request to the L3 Gateway API.
 */
export async function patchToGateway<T>(
  endpoint: string,
  data: unknown,
  options: Omit<FetchOptions, 'method' | 'body'> = {}
): Promise<T> {
  return fetchFromGateway<T>(endpoint, {
    ...options,
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

/**
 * Makes a DELETE request to the L3 Gateway API.
 */
export async function deleteFromGateway<T>(
  endpoint: string,
  options: Omit<FetchOptions, 'method'> = {}
): Promise<T> {
  return fetchFromGateway<T>(endpoint, {
    ...options,
    method: 'DELETE',
  });
}

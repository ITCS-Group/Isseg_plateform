import { ApiError } from "./apiError";
import { fetchAvecSession } from "./session";

export { API_URL, ApiError } from "./apiError";

interface ApiFetchOptions extends Omit<RequestInit, "body" | "headers"> {
  token?: string | null;
  body?: unknown;
  headers?: Record<string, string>;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { token, body, headers, ...rest } = options;

  const res = await fetchAvecSession(
    path,
    {
      ...rest,
      credentials: "include",
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    },
    token,
  );

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(res.status, data.message ?? res.statusText);
  }

  return data as T;
}

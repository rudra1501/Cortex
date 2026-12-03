import {
  clearStoredTokens,
  getStoredTokens,
  updateStoredAccessToken,
} from "./auth-storage";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"
).replace(/\/+$/, "");

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function registerUnauthorizedHandler(handler: UnauthorizedHandler): () => void {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null;
    }
  };
}

async function refreshAccessTokenOnce(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const tokens = getStoredTokens();
    if (!tokens?.refreshToken) {
      return null;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });

      if (!response.ok) {
        clearStoredTokens();
        return null;
      }

      const data = (await response.json()) as { accessToken?: string };
      if (!data.accessToken) {
        clearStoredTokens();
        return null;
      }

      updateStoredAccessToken(data.accessToken);
      return data.accessToken;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

const AUTH_SKIP_REFRESH_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
]);

export type AuthorizedFetchOptions = RequestInit & {
  skipAuth?: boolean;
};

/**
 * Performs a fetch against the Cortex API with Bearer auth and single-flight
 * access-token refresh on 401 responses.
 */
export async function authorizedFetch(
  path: string,
  options: AuthorizedFetchOptions = {},
  retry = true,
): Promise<Response> {
  const { skipAuth = false, headers: rawHeaders, body, ...rest } = options;
  const headers = new Headers(rawHeaders);

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (!isFormData && body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (!skipAuth) {
    const tokens = getStoredTokens();
    if (tokens?.accessToken) {
      headers.set("Authorization", `Bearer ${tokens.accessToken}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers,
      body,
    });
  } catch {
    throw new ApiError(
      0,
      "Unable to reach the Cortex API. Check that the backend server is running.",
    );
  }

  if (
    response.status === 401 &&
    retry &&
    !skipAuth &&
    !AUTH_SKIP_REFRESH_PATHS.has(path)
  ) {
    const newAccessToken = await refreshAccessTokenOnce();
    if (newAccessToken) {
      return authorizedFetch(path, options, false);
    }
    clearStoredTokens();
    unauthorizedHandler?.();
  }

  return response;
}

export async function extractErrorMessage(response: Response): Promise<string> {
  const fallback = `Request failed (${response.status})`;
  try {
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const data = (await response.json()) as { message?: string };
      if (typeof data.message === "string" && data.message.trim().length > 0) {
        return data.message;
      }
    } else {
      const text = await response.text();
      if (text.trim().length > 0) {
        return text;
      }
    }
  } catch {
    // Ignore parse failure and fall back to status text.
  }
  return fallback;
}

export async function apiFetch<T>(
  path: string,
  options: AuthorizedFetchOptions = {},
): Promise<T> {
  const response = await authorizedFetch(path, options);

  if (!response.ok) {
    const message = await extractErrorMessage(response);
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

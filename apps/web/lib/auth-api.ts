import { apiFetch } from "./api";
import type { AuthResponse } from "./types";

export type MeResponse = {
  userId: string;
  email: string;
};

export function loginRequest(email: string, password: string) {
  return apiFetch<AuthResponse>("/auth/login", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({ email, password }),
  });
}

export function registerRequest(email: string, password: string) {
  return apiFetch<AuthResponse>("/auth/register", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({ email, password }),
  });
}

export function getMeRequest() {
  return apiFetch<MeResponse>("/me", {
    method: "GET",
  });
}

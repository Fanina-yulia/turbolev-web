"use client";

/** Fetch wrapper for client components: on 401 sends the user to /login. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (res.status === 401) {
    window.location.href = "/login";
    throw new Error("unauthorized");
  }
  const data = (await res.json()) as T & { error?: string; message?: string };
  if (!res.ok) {
    const err = new Error(data.error ?? "request_failed") as Error & {
      status?: number;
      payload?: unknown;
    };
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

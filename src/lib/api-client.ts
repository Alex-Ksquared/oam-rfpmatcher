export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) { super(message); }
}

/** fetch for the app's own JSON API. Pass a FormData body for uploads. Throws ApiError with a message that is safe to show. */
export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const isForm = init.body instanceof FormData;
  const res = await fetch(path, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: init.body === undefined || isForm ? undefined : { "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : isForm ? (init.body as FormData) : JSON.stringify(init.body),
    signal: init.signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? "internal", data?.error?.message ?? "The request failed. Try again.", data?.error?.details);
  return data as T;
}

export type JobView = { id: string; type: string; status: "queued" | "running" | "succeeded" | "failed"; progress: number; message: string | null; error: string | null; result: Record<string, unknown> | null };

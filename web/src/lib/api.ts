import type {
  AppointmentSlot,
  AppUser,
  AuthResponse,
  Counter,
  CounterStatus,
  QueueSummary,
  QueueToken,
  ServiceCenter,
  UserRole,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

export function wsCenterUrl(centerId: number): string {
  const url = new URL(API_BASE_URL);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = `/ws/centers/${centerId}`;
  return url.toString();
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const detail =
      data && typeof data === "object" && "detail" in data
        ? String(data.detail)
        : `Request failed (${res.status})`;
    throw new Error(detail);
  }
  return data as T;
}

export const api = {
  register(payload: {
    full_name: string;
    email: string;
    password: string;
    role: UserRole;
  }): Promise<AuthResponse> {
    return request<AuthResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  login(payload: { email: string; password: string }): Promise<AuthResponse> {
    return request<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getMe(token: string): Promise<AppUser> {
    return request<AppUser>("/api/v1/auth/me", {}, token);
  },

  listCenters(): Promise<ServiceCenter[]> {
    return request<ServiceCenter[]>("/api/v1/centers");
  },

  createCenter(
    token: string,
    payload: {
      name: string;
      category: string;
      location: string;
      avg_service_minutes: number;
    },
  ): Promise<ServiceCenter> {
    return request<ServiceCenter>(
      "/api/v1/centers",
      { method: "POST", body: JSON.stringify(payload) },
      token,
    );
  },

  listCounters(centerId: number): Promise<Counter[]> {
    return request<Counter[]>(`/api/v1/centers/${centerId}/counters`);
  },

  createCounter(
    token: string,
    centerId: number,
    payload: { name: string },
  ): Promise<Counter> {
    return request<Counter>(
      `/api/v1/centers/${centerId}/counters`,
      { method: "POST", body: JSON.stringify(payload) },
      token,
    );
  },

  updateCounterStatus(
    token: string,
    counterId: number,
    status: CounterStatus,
  ): Promise<Counter> {
    return request<Counter>(
      `/api/v1/centers/counters/${counterId}/status`,
      { method: "PATCH", body: JSON.stringify({ status }) },
      token,
    );
  },

  getCenterQueue(centerId: number): Promise<QueueSummary> {
    return request<QueueSummary>(`/api/v1/centers/${centerId}/queue`);
  },

  bookToken(
    token: string,
    centerId: number,
    notes?: string,
  ): Promise<QueueToken> {
    return request<QueueToken>(
      `/api/v1/centers/${centerId}/tokens`,
      { method: "POST", body: JSON.stringify({ notes: notes || null }) },
      token,
    );
  },

  getMyTokens(token: string): Promise<QueueToken[]> {
    return request<QueueToken[]>("/api/v1/tokens/me", {}, token);
  },

  cancelToken(token: string, tokenId: number): Promise<QueueToken> {
    return request<QueueToken>(
      `/api/v1/tokens/${tokenId}/cancel`,
      { method: "POST" },
      token,
    );
  },

  callNextToken(token: string, counterId: number): Promise<QueueToken> {
    return request<QueueToken>(
      `/api/v1/counters/${counterId}/call-next`,
      { method: "POST" },
      token,
    );
  },

  updateTokenStatus(
    token: string,
    tokenId: number,
    status: "completed" | "no_show",
  ): Promise<QueueToken> {
    return request<QueueToken>(
      `/api/v1/tokens/${tokenId}/status`,
      { method: "PATCH", body: JSON.stringify({ status }) },
      token,
    );
  },

  listSlots(centerId: number): Promise<AppointmentSlot[]> {
    return request<AppointmentSlot[]>(`/api/v1/centers/${centerId}/slots`);
  },

  createSlot(
    token: string,
    centerId: number,
    payload: { slot_date: string; start_time: string; end_time: string },
  ): Promise<AppointmentSlot> {
    return request<AppointmentSlot>(
      `/api/v1/centers/${centerId}/slots`,
      { method: "POST", body: JSON.stringify(payload) },
      token,
    );
  },

  bookSlot(token: string, slotId: number): Promise<AppointmentSlot> {
    return request<AppointmentSlot>(
      `/api/v1/slots/${slotId}/book`,
      { method: "POST" },
      token,
    );
  },

  checkInSlot(token: string, slotId: number): Promise<QueueToken> {
    return request<QueueToken>(
      `/api/v1/slots/${slotId}/check-in`,
      { method: "POST" },
      token,
    );
  },
};

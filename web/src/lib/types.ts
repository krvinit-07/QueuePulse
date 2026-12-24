export type UserRole = "user" | "staff" | "admin";
export type CounterStatus = "open" | "paused" | "closed";
export type TokenStatus = "waiting" | "serving" | "completed" | "cancelled" | "no_show";

export interface AppUser {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: AppUser;
}

export interface ServiceCenter {
  id: number;
  name: string;
  category: string;
  location: string;
  avg_service_minutes: number;
  is_active: boolean;
  created_at: string;
}

export interface Counter {
  id: number;
  service_center_id: number;
  name: string;
  staff_id: number | null;
  status: CounterStatus;
}

export interface QueueToken {
  id: number;
  service_center_id: number;
  user_id: number;
  counter_id: number | null;
  token_number: number;
  queue_date: string;
  status: TokenStatus;
  notes: string | null;
  created_at: string;
  called_at: string | null;
  completed_at: string | null;
  position_ahead: number | null;
  estimated_wait_minutes: number | null;
}

export interface QueueSummary {
  service_center: ServiceCenter;
  queue_date: string;
  open_counters: number;
  waiting_count: number;
  serving_tokens: QueueToken[];
  waiting_tokens: QueueToken[];
}

export type SlotStatus = "available" | "booked" | "checked_in" | "cancelled";

export interface AppointmentSlot {
  id: number;
  service_center_id: number;
  slot_date: string;
  start_time: string;
  end_time: string;
  status: SlotStatus;
  booked_by_user_id: number | null;
  token_id: number | null;
  version: number;
}

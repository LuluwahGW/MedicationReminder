// Client for the Medication Reminder API (external FastAPI service).
import { getToken, setToken } from "@/lib/auth";

// "" = same origin (the backend serves this app); otherwise an absolute URL. Set VITE_API_BASE_URL
// at build time to override, e.g. "" for the bundled build or http://127.0.0.1:8000 for local dev.
const configuredBase = import.meta.env.VITE_API_BASE_URL as string | undefined;
export const API_BASE_URL = configuredBase ?? "https://medication-reminder-back-end.replit.app";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type Frequency = "ONCE" | "DAILY" | "WEEKLY" | "MONTHLY";
export type User = { id?: number; name: string; email: string };
export type LoginResponse = { access_token: string; token_type: string; user_email: string };
export type Medication = { id: number; user_id: number; name: string; dosage: string; archived: boolean };
export type Reminder = {
  id: number;
  medication_id: number;
  name: string;
  reminder_time: string;
  frequency: Frequency;
  message: string;
  isTaken: boolean;
  created_at: string;
  updated_at: string | null;
};
export type ReminderInput = Omit<Reminder, "id" | "isTaken" | "created_at" | "updated_at">;
export type InviteLink = { token: string; expires_at: string };
export type InvitePreview = { patient_name: string | null; patient_email: string; expires_at: string };
export type MyCaregiver = {
  id: number;
  cg_id: number;
  caregiver_name: string | null;
  caregiver_email: string;
  status: "PENDING" | "ACCEPTED";
};
export type Patient = { patient_id: number; patient_email: string; medications: Medication[] };

function readDetail(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("detail" in body)) return null;
  const detail = (body as { detail: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0] && typeof detail[0] === "object" && "msg" in detail[0]) {
    return String((detail[0] as { msg: unknown }).msg).replace(/^Value error, /, "");
  }
  return null;
}

type RequestOptions = { method?: string; json?: unknown; form?: URLSearchParams; auth?: boolean; fallback?: string };

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = "GET", json, form, auth = true, fallback = "Something went wrong. Please try again." } = opts;
  const headers: Record<string, string> = {};
  const token = auth ? getToken() : null;
  if (token) headers["Authorization"] = `Bearer ${token}`;
  let body: BodyInit | null = null;
  if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  } else if (form) body = form;

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { method, headers, body });
  } catch {
    throw new ApiError(0, "Can't reach the reminder service. Check your connection and try again.");
  }
  if (res.status === 401 && token) {
    setToken(null); // session expired: the signed-in layout sends the user to log in
    throw new ApiError(401, "Your session has ended. Please log in again.");
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) throw new ApiError(res.status, readDetail(parsed) ?? fallback);
  return parsed as T;
}

// Account
export const registerUser = (input: { name: string; email: string; password: string }) =>
  request<User>("/users/register", { method: "POST", json: input, auth: false, fallback: "We couldn't create your account. Please try again." });

export function loginUser(input: { email: string; password: string }) {
  const form = new URLSearchParams({ username: input.email, password: input.password });
  // The service answers unknown emails with a 500, so treat server failures as bad credentials.
  return request<LoginResponse>("/login", { method: "POST", form, auth: false, fallback: "Incorrect email or password" }).catch(
    (err: ApiError) => {
      if (err.status >= 500) throw new ApiError(401, "Incorrect email or password");
      throw err;
    },
  );
}

export const getMe = () => request<User>("/me");
export const updateMe = (input: { name?: string; email?: string }) => request<User>("/users/me", { method: "PATCH", json: input });
export const deleteMe = () =>
  request<void>("/users/me", {
    method: "DELETE",
    fallback: "We couldn't delete your account right now. If you've shared an invite link before, the service can't remove it yet.",
  });

// Medications
export const listMedications = () => request<Medication[]>("/medications/me");
export const listArchivedMedications = () => request<Medication[]>("/medications/archived");
export const createMedication = (input: { name: string; dosage: string }) =>
  request<Medication>("/medications/", { method: "POST", json: input });
export const updateMedication = (id: number, input: Partial<Pick<Medication, "name" | "dosage" | "archived">>) =>
  request<Medication>(`/medications/${id}`, { method: "PUT", json: input });
export const archiveMedication = (id: number) => request<unknown>(`/medications/archive/${id}`, { method: "PUT" });
export const restoreMedication = (id: number) => updateMedication(id, { archived: false });
export const deleteMedication = (id: number) => request<void>(`/medications/${id}`, { method: "DELETE" });

// Reminders
export const listReminders = () => request<Reminder[]>("/reminders/");
export const createReminder = (input: ReminderInput) => request<Reminder>("/reminders/", { method: "POST", json: input });
export const updateReminder = (id: number, input: Partial<ReminderInput & { isTaken: boolean }>) =>
  request<Reminder>(`/reminders/${id}`, { method: "PATCH", json: input });
export const deleteReminder = (id: number) => request<unknown>(`/reminders/${id}`, { method: "DELETE" });

// Caregivers
export const listMyCaregivers = () => request<MyCaregiver[]>("/caregivers/me");
/** Takes the caregiver's user id (cg_id), not the assignment id. */
export const removeCaregiver = (caregiverUserId: number) => request<unknown>(`/caregivers/${caregiverUserId}`, { method: "DELETE" });
export const createInviteLink = () => request<InviteLink>("/caregivers/invite-links", { method: "POST" });
export const previewInvite = (token: string) => request<InvitePreview>(`/caregivers/invite-links/${encodeURIComponent(token)}`);
export const acceptInvite = (token: string) =>
  request<unknown>(`/caregivers/invite-links/${encodeURIComponent(token)}/accept`, { method: "POST" });
export const listMyPatients = () => request<Patient[]>("/caregivers/me/patients");
export const listPatientMedications = (patientId: number) => request<Medication[]>(`/caregivers/patients/${patientId}/medications`);

// Motivation
export const getMotivation = () => request<string>("/motivation/random");

import { API_BASE_URL } from "../config/auth";

export interface CategoryItem {
  category_id: number;
  category_name: string;
  description?: string;
  icon?: string;
  complaint_count?: number;
}

export interface ComplaintItem {
  complaint_id: number;
  user_id?: number;
  category_id: number;
  description: string;
  image_path?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  address: string;
  status: string;
  created_at: string;
  updated_at?: string;
  category_name: string;
  category_icon?: string;
}

export interface TimelineEvent {
  old_status: string;
  new_status: string;
  admin_remark: string;
  updated_at: string;
}

export interface TrackComplaintResult {
  complaint: ComplaintItem;
  timeline: TimelineEvent[];
}

export interface SelectedPhoto {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
}

export interface SubmitComplaintInput {
  userId: number | string;
  categoryId: number;
  description: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  photo?: SelectedPhoto | null;
}

export interface SubmitComplaintResult {
  complaint_id: number;
  status: string;
  message: string;
}

function authHeaders(token?: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function inferImageMeta(photo: SelectedPhoto): { type: string; name: string } {
  const uriParts = photo.uri.split("?")[0].split("/");
  const rawName = photo.fileName || uriParts[uriParts.length - 1] || "evidence.jpg";
  const extMatch = rawName.toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : "jpg";
  const mimeMap: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };
  const type = photo.mimeType || mimeMap[ext] || "image/jpeg";
  const name = extMatch ? rawName : `${rawName}.${ext}`;
  return { type, name };
}

export async function fetchCategories(
  token?: string | null
): Promise<CategoryItem[]> {
  const response = await fetch(`${API_BASE_URL}/api/admin/categories`, {
    headers: authHeaders(token),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || "Failed to load categories.");
  }
  return Array.isArray(data.categories) ? data.categories : [];
}

export async function submitComplaint(
  input: SubmitComplaintInput,
  token?: string | null
): Promise<SubmitComplaintResult> {
  const formData = new FormData();
  formData.append("user_id", String(input.userId));
  formData.append("category_id", String(input.categoryId));
  formData.append("description", input.description.trim());
  formData.append("address", input.address.trim());

  if (input.latitude !== undefined && input.latitude !== null) {
    formData.append("latitude", String(input.latitude));
  }
  if (input.longitude !== undefined && input.longitude !== null) {
    formData.append("longitude", String(input.longitude));
  }

  if (input.photo?.uri) {
    const { type, name } = inferImageMeta(input.photo);
    formData.append("image", {
      uri: input.photo.uri,
      type,
      name,
    } as unknown as Blob);
  }

  const response = await fetch(`${API_BASE_URL}/api/citizen/complaints`, {
    method: "POST",
    headers: authHeaders(token),
    body: formData,
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || "Failed to submit complaint.");
  }

  return {
    complaint_id: Number(data.complaint_id),
    status: data.status || "Submitted",
    message: data.message || "Complaint submitted successfully.",
  };
}

export async function fetchUserComplaints(
  userId: number | string,
  token?: string | null
): Promise<ComplaintItem[]> {
  const response = await fetch(
    `${API_BASE_URL}/api/citizen/complaints/user/${encodeURIComponent(String(userId))}`,
    {
      headers: authHeaders(token),
    }
  );
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || "Failed to load your reports.");
  }
  return Array.isArray(data.complaints) ? data.complaints : [];
}

export async function trackComplaint(
  complaintId: number,
  token?: string | null
): Promise<TrackComplaintResult> {
  const response = await fetch(
    `${API_BASE_URL}/api/citizen/complaints/${complaintId}/track`,
    {
      headers: authHeaders(token),
    }
  );
  const data = await response.json();
  if (!response.ok || !data.success || !data.complaint) {
    throw new Error(data.message || "Failed to load complaint timeline.");
  }
  return {
    complaint: data.complaint,
    timeline: Array.isArray(data.timeline) ? data.timeline : [],
  };
}

export function formatComplaintCode(complaintId: number): string {
  return `CI-2026-${String(complaintId).padStart(5, "0")}`;
}

export function formatComplaintDate(dateStr?: string): string {
  if (!dateStr) return "N/A";
  const parsed = new Date(dateStr.replace(" ", "T"));
  if (isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function getStatusStyle(status: string): {
  color: string;
  bg: string;
  icon: keyof typeof import("@expo/vector-icons").Ionicons.glyphMap;
} {
  switch (status) {
    case "Resolved":
      return { color: "#15803D", bg: "#E5F4EC", icon: "checkmark-circle-outline" };
    case "In Progress":
      return { color: "#2871A8", bg: "#E8F2FA", icon: "construct-outline" };
    case "Under Review":
      return { color: "#A36B12", bg: "#FFF2D8", icon: "search-outline" };
    default:
      return { color: "#1B5E43", bg: "#E8F3EE", icon: "document-text-outline" };
  }
}

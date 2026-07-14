/**
 * Cliente de la API.
 *
 * Todo pasa por `/api/*`, que Next reescribe al backend: mismo origen, sin
 * CORS y sin exponer la URL interna al navegador.
 */

export type UserRole = "administrator" | "editor" | "viewer";

export type DocumentStatus =
  | "pending"
  | "extracting"
  | "chunking"
  | "embedding"
  | "ready"
  | "rejected"
  | "failed";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
}

export interface Collection {
  id: string;
  name: string;
  description: string | null;
  chunk_size_tokens: number;
  chunk_overlap_tokens: number;
  reranking_enabled: boolean;
}

export interface DocumentSummary {
  id: string;
  collection_id: string;
  title: string;
  original_filename: string;
  size_bytes: number;
  page_count: number | null;
  status: DocumentStatus;
  status_detail: string | null;
  tags: string[];
  created_at: string;
}

export interface DocumentDetail extends DocumentSummary {
  chunk_count: number;
  download_url: string;
}

export interface UploadRejection {
  filename: string;
  reason: string;
}

export interface UploadResult {
  accepted: DocumentSummary[];
  rejected: UploadRejection[];
}

export interface Conversation {
  id: string;
  title: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface Citation {
  chunk_id: string;
  document_id: string;
  document_title: string;
  page: number;
  quoted_text: string;
  score: number;
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  abstained: boolean;
  rewritten_query: string | null;
  citations: Citation[];
  created_at: string;
}

export interface SearchHit {
  chunk_id: string;
  document_id: string;
  document_title: string;
  text: string;
  page_start: number;
  page_end: number;
  section_title: string | null;
  score: number;
  vector_rank: number | null;
  lexical_rank: number | null;
}

const ACCESS_TOKEN_KEY = "rag.access_token";
const REFRESH_TOKEN_KEY = "rag.refresh_token";

export const tokens = {
  access: () => (typeof window === "undefined" ? null : localStorage.getItem(ACCESS_TOKEN_KEY)),
  refresh: () => (typeof window === "undefined" ? null : localStorage.getItem(REFRESH_TOKEN_KEY)),
  set(access: string, refresh: string) {
    localStorage.setItem(ACCESS_TOKEN_KEY, access);
    localStorage.setItem(REFRESH_TOKEN_KEY, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  },
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Extrae el mensaje de error de FastAPI, que a veces es string y a veces lista. */
function readDetail(body: unknown, fallback: string): string {
  if (typeof body !== "object" || body === null) return fallback;
  const detail = (body as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const first = detail[0] as { msg?: string } | undefined;
    if (first?.msg) return first.msg;
  }
  return fallback;
}

let refreshing: Promise<boolean> | null = null;

/**
 * Renueva el access token. Las peticiones concurrentes comparten una sola
 * llamada: el refresh rota el token en el servidor, así que dos renovaciones
 * en paralelo harían que la segunda invalide a la primera y cierre la sesión.
 */
async function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;

  refreshing = (async () => {
    const refresh_token = tokens.refresh();
    if (!refresh_token) return false;

    const response = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token }),
    });
    if (!response.ok) {
      tokens.clear();
      return false;
    }
    const data = await response.json();
    tokens.set(data.access_token, data.refresh_token);
    return true;
  })();

  try {
    return await refreshing;
  } finally {
    refreshing = null;
  }
}

export async function request<T>(
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<T> {
  const headers = new Headers(init.headers);
  const access = tokens.access();
  if (access) headers.set("Authorization", `Bearer ${access}`);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`/api${path}`, { ...init, headers });

  if (response.status === 401 && retry && (await refreshSession())) {
    return request<T>(path, init, false);
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, readDetail(body, `Error ${response.status}`));
  }

  if (response.status === 204) return undefined as T;
  return response.json();
}

export const api = {
  login: (email: string, password: string, remember_me: boolean) =>
    request<{ access_token: string; refresh_token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, remember_me }),
    }),

  register: (email: string, password: string, full_name: string) =>
    request<User>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, full_name }),
    }),

  me: () => request<User>("/auth/me"),

  logout: async () => {
    const refresh_token = tokens.refresh();
    if (refresh_token) {
      await request<void>("/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refresh_token }),
      }).catch(() => undefined);
    }
    tokens.clear();
  },

  collections: () => request<Collection[]>("/collections"),

  createCollection: (name: string, description?: string) =>
    request<Collection>("/collections", {
      method: "POST",
      body: JSON.stringify({ name, description: description || null }),
    }),

  documents: (collectionId?: string) =>
    request<DocumentSummary[]>(
      collectionId ? `/documents?collection_id=${collectionId}` : "/documents",
    ),

  document: (id: string) => request<DocumentDetail>(`/documents/${id}`),

  upload: (collectionId: string, files: File[]) => {
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    return request<UploadResult>(`/documents?collection_id=${collectionId}`, {
      method: "POST",
      body: form,
    });
  },

  deleteDocument: (id: string) => request<void>(`/documents/${id}`, { method: "DELETE" }),

  retryDocument: (id: string) =>
    request<DocumentSummary>(`/documents/${id}/retry`, { method: "POST" }),

  conversations: () => request<Conversation[]>("/conversations"),

  createConversation: (collection_ids: string[]) =>
    request<Conversation>("/conversations", {
      method: "POST",
      body: JSON.stringify({ collection_ids }),
    }),

  deleteConversation: (id: string) =>
    request<void>(`/conversations/${id}`, { method: "DELETE" }),

  messages: (id: string) => request<Message[]>(`/conversations/${id}/messages`),

  stop: (id: string) => request<{ detail: string }>(`/conversations/${id}/stop`, { method: "POST" }),

  search: (query: string, mode: "hybrid" | "vector" | "lexical", limit = 10) =>
    request<{ hits: SearchHit[] }>("/search", {
      method: "POST",
      body: JSON.stringify({ query, mode, limit }),
    }),

  exportUrl: (id: string, format: "markdown" | "pdf") =>
    `/api/conversations/${id}/export?format=${format}`,
};

/**
 * Consumo del stream SSE del chat (FR-033).
 *
 * No se usa EventSource: solo admite GET y no deja mandar la cabecera de
 * autenticación. Con fetch + ReadableStream se controlan ambas cosas.
 */

import { ApiError, tokens } from "./api";

export interface StageEvent {
  type: "stage";
  stage: "rewriting" | "retrieving" | "reranking" | "generating" | "abstaining";
}

export interface TokenEvent {
  type: "token";
  text: string;
}

export interface DoneEvent {
  type: "done";
  message_id: string;
  abstained: boolean;
  stopped: boolean;
  citations: {
    chunk_id: string;
    document_id: string;
    document_title: string;
    page: number;
    quoted_text: string;
    score: number;
  }[];
}

export interface ErrorEvent {
  type: "error";
  detail: string;
}

export type AskEvent = StageEvent | TokenEvent | DoneEvent | ErrorEvent;

export async function* askStream(
  conversationId: string,
  question: string,
  signal?: AbortSignal,
): AsyncGenerator<AskEvent> {
  const response = await fetch(`/api/conversations/${conversationId}/ask`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokens.access() ?? ""}`,
    },
    body: JSON.stringify({ question }),
    signal,
  });

  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => null);
    const detail =
      typeof body?.detail === "string" ? body.detail : `Error ${response.status}`;
    throw new ApiError(response.status, detail);
  }

  yield* parseSse(response.body);
}

export async function* regenerateStream(
  conversationId: string,
  signal?: AbortSignal,
): AsyncGenerator<AskEvent> {
  const response = await fetch(`/api/conversations/${conversationId}/regenerate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokens.access() ?? ""}` },
    signal,
  });

  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => null);
    const detail =
      typeof body?.detail === "string" ? body.detail : `Error ${response.status}`;
    throw new ApiError(response.status, detail);
  }

  yield* parseSse(response.body);
}

async function* parseSse(body: ReadableStream<Uint8Array>): AsyncGenerator<AskEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    // stream: true importa — un carácter multibyte puede quedar partido entre
    // dos chunks de red, y sin esto se decodificaría mal.
    buffer += decoder.decode(value, { stream: true });

    // Los eventos SSE se separan por línea en blanco. Se procesa solo lo que
    // esté completo; el resto queda en el buffer para la vuelta siguiente.
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";

    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      try {
        yield JSON.parse(line.slice(6)) as AskEvent;
      } catch {
        // Un evento ilegible no debe cortar el stream entero.
      }
    }
  }
}

export interface DocumentEvent {
  document_id: string;
  title: string;
  status: string;
  status_detail: string | null;
  page_count: number | null;
}

/**
 * Estado de ingesta en tiempo real (FR-054).
 *
 * No se usa EventSource por lo mismo que en el chat: solo admite GET sin
 * cabeceras, y hace falta mandar el token.
 */
export async function* documentEvents(
  collectionId: string | null,
  signal: AbortSignal,
): AsyncGenerator<DocumentEvent> {
  const query = collectionId ? `?collection_id=${collectionId}` : "";
  const response = await fetch(`/api/documents/events/stream${query}`, {
    headers: { Authorization: `Bearer ${tokens.access() ?? ""}` },
    signal,
  });

  if (!response.ok || !response.body) {
    throw new ApiError(response.status, `Error ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";

    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      try {
        yield JSON.parse(line.slice(6)) as DocumentEvent;
      } catch {
        // Los comentarios de keepalive no son JSON: se ignoran.
      }
    }
  }
}

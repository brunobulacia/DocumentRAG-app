"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  ApiError,
  api,
  type DocumentStatus,
  type DocumentSummary,
  type UploadRejection,
} from "@/lib/api";
import { RequireAuth } from "@/components/RequireAuth";
import { documentEvents } from "@/lib/stream";

const ESTADOS: Record<DocumentStatus, { texto: string; clase: string }> = {
  pending: { texto: "En cola", clase: "bg-zinc-100 text-zinc-700" },
  extracting: { texto: "Extrayendo", clase: "bg-blue-100 text-blue-700" },
  chunking: { texto: "Troceando", clase: "bg-blue-100 text-blue-700" },
  embedding: { texto: "Vectorizando", clase: "bg-blue-100 text-blue-700" },
  ready: { texto: "Listo", clase: "bg-green-100 text-green-700" },
  rejected: { texto: "Rechazado", clase: "bg-amber-100 text-amber-800" },
  failed: { texto: "Falló", clase: "bg-red-100 text-red-700" },
};

export default function DocumentsPage() {
  return (
    <RequireAuth>
      <Documents />
    </RequireAuth>
  );
}

function Documents() {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [coleccion, setColeccion] = useState<string>("");
  const [rechazos, setRechazos] = useState<UploadRejection[]>([]);
  const [error, setError] = useState<string | null>(null);

  const { data: colecciones } = useQuery({ queryKey: ["collections"], queryFn: api.collections });

  const { data: documentos } = useQuery({
    queryKey: ["documents"],
    queryFn: () => api.documents(),
  });

  // FR-054: el estado llega empujado por SSE, no consultando en bucle. El
  // servidor cierra el stream a los 5 minutos y el efecto reconecta solo.
  useEffect(() => {
    const controller = new AbortController();
    let vivo = true;

    (async () => {
      while (vivo) {
        try {
          for await (const evento of documentEvents(null, controller.signal)) {
            queryClient.setQueryData<DocumentSummary[]>(["documents"], (previo) => {
              if (!previo) return previo;
              const encontrado = previo.some((d) => d.id === evento.document_id);
              // Un documento que aún no está en la lista (recién subido por otra
              // pestaña) obliga a recargar: el evento no trae todos los campos.
              if (!encontrado) {
                queryClient.invalidateQueries({ queryKey: ["documents"] });
                return previo;
              }
              return previo.map((d) =>
                d.id === evento.document_id
                  ? {
                      ...d,
                      status: evento.status as DocumentStatus,
                      status_detail: evento.status_detail,
                      page_count: evento.page_count,
                    }
                  : d,
              );
            });
          }
        } catch {
          if (!vivo) return;
        }
        // Pausa antes de reconectar para no martillar si el backend está caído.
        await new Promise((r) => setTimeout(r, 1000));
      }
    })();

    return () => {
      vivo = false;
      controller.abort();
    };
  }, [queryClient]);

  // La colección efectiva: `coleccion` está vacía hasta que el usuario toca el
  // selector, así que sin el fallback la subida mandaba un id vacío.
  const activa = coleccion || colecciones?.[0]?.id || "";

  const subir = useMutation({
    mutationFn: (files: File[]) => api.upload(activa, files),
    onSuccess: (result) => {
      setRechazos(result.rejected);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Error al subir"),
  });

  const borrar = useMutation({
    mutationFn: api.deleteDocument,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["documents"] }),
  });

  const reintentar = useMutation({
    mutationFn: api.retryDocument,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["documents"] }),
    onError: (err) => setError(err instanceof ApiError ? err.message : "Error al reintentar"),
  });

  const crearColeccion = useMutation({
    mutationFn: (name: string) => api.createCollection(name),
    onSuccess: (nueva) => {
      setColeccion(nueva.id);
      queryClient.invalidateQueries({ queryKey: ["collections"] });
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">Documentos</h1>

        <select
          className="ml-auto rounded border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          value={activa}
          onChange={(e) => setColeccion(e.target.value)}
        >
          {colecciones?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <button
          onClick={() => {
            const name = prompt("Nombre de la colección");
            if (name) crearColeccion.mutate(name);
          }}
          className="rounded border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Nueva colección
        </button>

        <input
          ref={fileInput}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.md"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length && activa) subir.mutate(files);
            e.target.value = "";
          }}
        />
        <button
          onClick={() => fileInput.current?.click()}
          disabled={!activa || subir.isPending}
          className="rounded bg-zinc-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {subir.isPending ? "Subiendo…" : "Subir"}
        </button>
      </div>

      <p className="-mt-4 text-xs text-zinc-500">
        PDF con texto seleccionable, DOCX, TXT o Markdown. Los escaneos se rechazan:
        el sistema no aplica OCR.
      </p>

      {error && (
        <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}

      {/* Los rechazos de la subida no son errores del sistema: son archivos que
          el usuario tiene que corregir, y por eso se listan aparte. */}
      {rechazos.length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:border-amber-800 dark:bg-amber-950">
          <p className="font-medium text-amber-900 dark:text-amber-200">
            No se subieron {rechazos.length} archivo(s):
          </p>
          <ul className="mt-1 list-disc pl-5 text-amber-800 dark:text-amber-300">
            {rechazos.map((r) => (
              <li key={r.filename}>
                <strong>{r.filename}</strong>: {r.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="overflow-hidden rounded border border-zinc-200 dark:border-zinc-800">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-500 dark:bg-zinc-900">
            <tr>
              <th className="px-3 py-2">Título</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Págs.</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {documentos?.map((doc) => (
              <tr key={doc.id} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="px-3 py-2">
                  <div className="font-medium">{doc.title}</div>
                  {doc.status_detail && (
                    <div className="mt-0.5 text-xs text-zinc-500">{doc.status_detail}</div>
                  )}
                </td>
                <td className="px-3 py-2">
                  <span className={`rounded px-2 py-0.5 text-xs ${ESTADOS[doc.status].clase}`}>
                    {ESTADOS[doc.status].texto}
                  </span>
                </td>
                <td className="px-3 py-2 text-zinc-500">{doc.page_count ?? "—"}</td>
                <td className="px-3 py-2 text-right">
                  {/* Solo FAILED se reintenta: un rechazo daría el mismo
                      resultado y hay que subir otra versión. */}
                  {doc.status === "failed" && (
                    <button
                      onClick={() => reintentar.mutate(doc.id)}
                      className="mr-2 text-xs text-blue-600 underline"
                    >
                      Reintentar
                    </button>
                  )}
                  <button
                    onClick={() => borrar.mutate(doc.id)}
                    className="text-xs text-zinc-500 underline"
                  >
                    Borrar
                  </button>
                </td>
              </tr>
            ))}
            {documentos?.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-zinc-500">
                  Todavía no hay documentos.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

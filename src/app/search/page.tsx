"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, api } from "@/lib/api";
import { RequireAuth } from "@/components/RequireAuth";

type Modo = "hybrid" | "vector" | "lexical";

const MODOS: { valor: Modo; etiqueta: string; ayuda: string }[] = [
  { valor: "hybrid", etiqueta: "Híbrida", ayuda: "Vectorial + léxica, fusionadas con RRF" },
  { valor: "vector", etiqueta: "Vectorial", ayuda: "Solo similitud semántica" },
  { valor: "lexical", etiqueta: "Léxica", ayuda: "Solo full-text; no necesita embeddings" },
];

export default function SearchPage() {
  return (
    <RequireAuth>
      <Search />
    </RequireAuth>
  );
}

function Search() {
  const [query, setQuery] = useState("");
  const [modo, setModo] = useState<Modo>("hybrid");
  const [error, setError] = useState<string | null>(null);

  const buscar = useMutation({
    mutationFn: () => api.search(query, modo, 10),
    onMutate: () => setError(null),
    onError: (err) => setError(err instanceof ApiError ? err.message : "Error en la búsqueda"),
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold">Búsqueda</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Inspecciona la recuperación sin pasar por el LLM. Sirve para entender por qué
          una respuesta citó lo que citó.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) buscar.mutate();
        }}
        className="flex gap-2"
      >
        <input
          className="flex-1 rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
          placeholder="Consulta…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="rounded border border-zinc-300 px-2 dark:border-zinc-700 dark:bg-zinc-900"
          value={modo}
          onChange={(e) => setModo(e.target.value as Modo)}
        >
          {MODOS.map((m) => (
            <option key={m.valor} value={m.valor}>
              {m.etiqueta}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={buscar.isPending}
          className="rounded bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Buscar
        </button>
      </form>

      <p className="-mt-2 text-xs text-zinc-500">
        {MODOS.find((m) => m.valor === modo)?.ayuda}
      </p>

      {error && (
        <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="space-y-3">
        {buscar.data?.hits.map((hit, index) => (
          <article
            key={hit.chunk_id}
            className="rounded border border-zinc-200 px-4 py-3 dark:border-zinc-800"
          >
            <header className="flex items-baseline gap-2 text-sm">
              <span className="text-zinc-400">{index + 1}.</span>
              <span className="font-medium">{hit.document_title}</span>
              <span className="text-xs text-zinc-500">
                pág. {hit.page_start}
                {hit.page_end !== hit.page_start && `–${hit.page_end}`}
              </span>

              {/* Los rangos de origen explican la fusión: un chunk que aparece
                  en ambas listas sube aunque no lidere ninguna. */}
              <span className="ml-auto flex gap-1 text-xs">
                {hit.vector_rank && (
                  <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-700">
                    vec #{hit.vector_rank}
                  </span>
                )}
                {hit.lexical_rank && (
                  <span className="rounded bg-green-100 px-1.5 py-0.5 text-green-700">
                    léx #{hit.lexical_rank}
                  </span>
                )}
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                  {hit.score.toFixed(4)}
                </span>
              </span>
            </header>

            <p className="mt-2 line-clamp-4 text-sm text-zinc-600 dark:text-zinc-400">
              {hit.text}
            </p>
          </article>
        ))}

        {buscar.data?.hits.length === 0 && (
          <p className="py-8 text-center text-sm text-zinc-500">Sin resultados.</p>
        )}
      </div>
    </div>
  );
}

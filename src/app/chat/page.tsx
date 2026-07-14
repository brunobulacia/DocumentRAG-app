"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, type Citation, type Message } from "@/lib/api";
import { RequireAuth } from "@/components/RequireAuth";
import { askStream, regenerateStream, type AskEvent } from "@/lib/stream";

const ETAPAS: Record<string, string> = {
  rewriting: "Reformulando la pregunta…",
  retrieving: "Buscando en los documentos…",
  reranking: "Ordenando por relevancia…",
  generating: "Redactando…",
  abstaining: "Sin evidencia suficiente…",
};

export default function ChatPage() {
  return (
    <RequireAuth>
      <Chat />
    </RequireAuth>
  );
}

function Chat() {
  const queryClient = useQueryClient();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [pregunta, setPregunta] = useState("");
  // La pregunta solo se persiste al terminar el turno. Sin este eco, el
  // usuario escribe, envía y su texto desaparece hasta que llega la respuesta.
  const [enVuelo, setEnVuelo] = useState<string | null>(null);
  const [parcial, setParcial] = useState("");
  const [etapa, setEtapa] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generando, setGenerando] = useState(false);
  const finRef = useRef<HTMLDivElement>(null);

  const { data: colecciones, isLoading: cargandoColecciones } = useQuery({
    queryKey: ["collections"],
    queryFn: api.collections,
  });
  const { data: conversaciones } = useQuery({
    queryKey: ["conversations"],
    queryFn: api.conversations,
  });
  const { data: mensajes } = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: () => api.messages(conversationId!),
    enabled: conversationId !== null,
  });

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mensajes, parcial]);

  const nueva = useMutation({
    mutationFn: () => api.createConversation(colecciones!.map((c) => c.id)),
    onSuccess: (conv) => {
      setConversationId(conv.id);
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });

  const borrar = useMutation({
    mutationFn: api.deleteConversation,
    onSuccess: () => {
      setConversationId(null);
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });

  // El id se pasa explícito y no se toma del estado: cuando la conversación se
  // acaba de crear, `conversationId` todavía es null en este closure y la
  // invalidación apuntaría a una clave que no existe — la respuesta nunca
  // aparecería.
  async function consumir(stream: AsyncGenerator<AskEvent>, id: string) {
    setGenerando(true);
    setParcial("");
    setEtapa(null);
    setError(null);

    try {
      for await (const event of stream) {
        if (event.type === "stage") setEtapa(event.stage);
        if (event.type === "token") setParcial((prev) => prev + event.text);
        if (event.type === "error") setError(event.detail);
        if (event.type === "done") {
          // El mensaje ya está persistido: se recarga en vez de construirlo a
          // mano, para que la vista sea siempre lo que hay en la base.
          await queryClient.invalidateQueries({ queryKey: ["messages", id] });
          queryClient.invalidateQueries({ queryKey: ["conversations"] });
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Se cortó la conexión");
    } finally {
      setGenerando(false);
      setParcial("");
      setEtapa(null);
      setEnVuelo(null);
    }
  }

  async function enviar(event: React.FormEvent) {
    event.preventDefault();
    if (!pregunta.trim() || generando) return;

    let id = conversationId;
    if (!id) {
      // `colecciones` es undefined mientras carga y [] cuando de verdad no hay
      // ninguna. Confundirlos mostraría "creá una colección" a quien ya tiene.
      if (cargandoColecciones) return;
      if (!colecciones?.length) {
        setError("Creá una colección y subí un documento antes de preguntar.");
        return;
      }
      const conv = await nueva.mutateAsync();
      id = conv.id;
    }

    const texto = pregunta;
    setPregunta("");
    setEnVuelo(texto);
    await consumir(askStream(id, texto), id);
  }

  return (
    <div className="grid gap-6 md:grid-cols-[220px_1fr]">
      <aside className="flex flex-col gap-2">
        <button
          onClick={() => setConversationId(null)}
          className="rounded bg-zinc-900 px-3 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Conversación nueva
        </button>

        {conversaciones?.map((conv) => (
          <button
            key={conv.id}
            onClick={() => setConversationId(conv.id)}
            className={`truncate rounded px-3 py-1.5 text-left text-sm ${
              conv.id === conversationId
                ? "bg-zinc-100 font-medium dark:bg-zinc-800"
                : "text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-900"
            }`}
          >
            {conv.title}
          </button>
        ))}
      </aside>

      <section className="flex min-h-[70vh] flex-col">
        <div className="flex-1 space-y-4">
          {mensajes?.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}

          {enVuelo && (
            <div className="ml-auto max-w-[80%] rounded-lg bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900">
              {enVuelo}
            </div>
          )}

          {parcial && (
            <div className="rounded-lg bg-zinc-50 px-4 py-3 dark:bg-zinc-900">
              <p className="whitespace-pre-wrap">{parcial}</p>
            </div>
          )}

          {etapa && !parcial && (
            <p className="animate-pulse text-sm text-zinc-500">{ETAPAS[etapa] ?? etapa}</p>
          )}

          {error && (
            <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
              {error}
            </p>
          )}

          <div ref={finRef} />
        </div>

        {conversationId && mensajes && mensajes.length > 0 && (
          <div className="mb-2 flex gap-3 text-xs text-zinc-500">
            <button
              onClick={() => consumir(regenerateStream(conversationId), conversationId)}
              disabled={generando}
              className="underline disabled:opacity-50"
            >
              Regenerar
            </button>
            <a href={api.exportUrl(conversationId, "markdown")} className="underline">
              Exportar .md
            </a>
            <a href={api.exportUrl(conversationId, "pdf")} className="underline">
              Exportar .pdf
            </a>
            <button
              onClick={() => borrar.mutate(conversationId)}
              className="ml-auto underline"
            >
              Borrar conversación
            </button>
          </div>
        )}

        <form onSubmit={enviar} className="flex gap-2">
          <input
            className="flex-1 rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            placeholder="Preguntá sobre tus documentos…"
            value={pregunta}
            onChange={(e) => setPregunta(e.target.value)}
            disabled={generando || cargandoColecciones}
          />
          {generando ? (
            <button
              type="button"
              onClick={() => conversationId && api.stop(conversationId)}
              className="rounded border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700"
            >
              Detener
            </button>
          ) : (
            <button
              type="submit"
              className="rounded bg-zinc-900 px-4 py-2 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              Enviar
            </button>
          )}
        </form>
      </section>
    </div>
  );
}

function MessageBubble({ message }: { message: Message }) {
  if (message.role === "user") {
    return (
      <div className="ml-auto max-w-[80%] rounded-lg bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900">
        {message.content}
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-zinc-50 px-4 py-3 dark:bg-zinc-900">
      <p className="whitespace-pre-wrap">{message.content}</p>

      {/* La abstención se marca explícitamente: que el sistema diga "no sé" es
          una respuesta correcta, no un fallo, y el usuario debe distinguirla. */}
      {message.abstained && (
        <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          Sin evidencia en los documentos disponibles.
        </p>
      )}

      {message.citations.length > 0 && <Citations citations={message.citations} />}
    </div>
  );
}

function Citations({ citations }: { citations: Citation[] }) {
  return (
    <div className="mt-3 border-t border-zinc-200 pt-2 dark:border-zinc-800">
      <p className="text-xs font-medium uppercase text-zinc-500">Fuentes</p>
      <ol className="mt-1 space-y-1">
        {citations.map((citation, index) => (
          <li key={`${citation.chunk_id}-${index}`} className="text-xs text-zinc-600 dark:text-zinc-400">
            <span className="font-medium">
              {index + 1}. {citation.document_title}
            </span>
            <span className="text-zinc-400"> · pág. {citation.page}</span>
            <blockquote className="mt-0.5 border-l-2 border-zinc-300 pl-2 italic dark:border-zinc-700">
              {citation.quoted_text}
            </blockquote>
          </li>
        ))}
      </ol>
    </div>
  );
}

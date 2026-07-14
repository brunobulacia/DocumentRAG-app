"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, api, tokens } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [modo, setModo] = useState<"login" | "registro">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [recordar, setRecordar] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setEnviando(true);

    try {
      if (modo === "registro") {
        await api.register(email, password, fullName);
      }
      const pair = await api.login(email, password, recordar);
      tokens.set(pair.access_token, pair.refresh_token);
      router.push("/chat");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo completar la operación");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <h1 className="text-2xl font-semibold">Document RAG</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Preguntá sobre tus documentos con citas verificables.
      </p>

      <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-3">
        {modo === "registro" && (
          <input
            className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            placeholder="Nombre"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        )}

        <input
          className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
          type="email"
          placeholder="Correo"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <input
          className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
          type="password"
          placeholder="Contraseña"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={modo === "registro" ? 10 : undefined}
        />
        {modo === "registro" && (
          <p className="-mt-1 text-xs text-zinc-500">Mínimo 10 caracteres.</p>
        )}

        <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <input
            type="checkbox"
            checked={recordar}
            onChange={(e) => setRecordar(e.target.checked)}
          />
          Recordar sesión
        </label>

        {error && (
          <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={enviando}
          className="rounded bg-zinc-900 px-3 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {enviando ? "…" : modo === "login" ? "Entrar" : "Crear cuenta"}
        </button>

        <button
          type="button"
          onClick={() => {
            setModo(modo === "login" ? "registro" : "login");
            setError(null);
          }}
          className="text-sm text-zinc-500 underline"
        >
          {modo === "login" ? "Crear una cuenta" : "Ya tengo cuenta"}
        </button>
      </form>
    </main>
  );
}

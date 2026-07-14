"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api, tokens } from "@/lib/api";
import { Nav } from "./Nav";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["me"],
    queryFn: api.me,
    // Sin token ni siquiera se intenta: evita un 401 en cada carga.
    enabled: typeof window !== "undefined" && tokens.access() !== null,
  });

  const sinSesion = (!isLoading && !data) || isError;

  useEffect(() => {
    if (sinSesion) router.replace("/login");
  }, [sinSesion, router]);

  if (isLoading) {
    return <p className="p-8 text-sm text-zinc-500">Cargando…</p>;
  }
  if (!data) return null;

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </>
  );
}

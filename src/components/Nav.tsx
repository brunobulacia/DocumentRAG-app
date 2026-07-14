"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

const LINKS = [
  { href: "/chat", label: "Chat" },
  { href: "/documents", label: "Documentos" },
  { href: "/search", label: "Búsqueda" },
];

export function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: user } = useQuery({ queryKey: ["me"], queryFn: api.me });

  async function logout() {
    await api.logout();
    router.push("/login");
  }

  return (
    <header className="border-b border-zinc-200 dark:border-zinc-800">
      <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
        <span className="font-semibold">Document RAG</span>

        <div className="flex gap-1">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`rounded px-3 py-1.5 text-sm transition ${
                pathname.startsWith(link.href)
                  ? "bg-zinc-100 font-medium dark:bg-zinc-800"
                  : "text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-900"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-3 text-sm">
          {user && <span className="text-zinc-500">{user.email}</span>}
          <button
            onClick={logout}
            className="rounded border border-zinc-300 px-3 py-1.5 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Salir
          </button>
        </div>
      </nav>
    </header>
  );
}

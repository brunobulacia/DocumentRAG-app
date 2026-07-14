import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El backend vive en otro origen. Se hace proxy desde el mismo origen para
  // no depender de CORS ni exponer la URL interna al navegador.
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.BACKEND_URL ?? "http://localhost:8000"}/:path*`,
      },
    ];
  },
};

export default nextConfig;

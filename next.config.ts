import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    agentUpgrade: "security",
  },
  outputFileTracingIncludes: {
    "/api/help/ask": ["./docs/help/**/*"],
    "/api/acesso/pre-cadastro": ["./src/assets/fonts/**/*"],
    "/api/acesso/cartao-imagem": ["./src/assets/fonts/**/*"],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
      },
      {
        protocol: "https",
        hostname: "storage.googleapis.com",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/super-admin",
        destination: "/superadmin",
        permanent: true,
      },
      {
        source: "/super_admin",
        destination: "/superadmin",
        permanent: true,
      },
      {
        source: "/admin/superadmin",
        destination: "/superadmin",
        permanent: true,
      },
      {
        source: "/gerencia",
        destination: "/superadmin",
        permanent: true,
      },
      {
        source: "/termos",
        destination: "/termos-de-uso",
        permanent: true,
      },
      {
        source: "/privacidade",
        destination: "/politica-de-privacidade",
        permanent: true,
      },
      {
        source: "/planos",
        destination: "/precos",
        permanent: true,
      },
      {
        source: "/precos-e-planos",
        destination: "/precos",
        permanent: true,
      },
      {
        source: "/planos-e-precos",
        destination: "/precos",
        permanent: true,
      },
      {
        source: "/ajuda",
        destination: "/manual",
        permanent: true,
      },
      {
        source: "/help",
        destination: "/manual",
        permanent: true,
      },
      {
        source: "/b2b",
        destination: "/parceiros",
        permanent: true,
      },
    ];
  },
  async headers() {
    const contentSecurityPolicy = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.googletagmanager.com https://www.google-analytics.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://storage.googleapis.com https://lh3.googleusercontent.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.cloudfunctions.net https://*.firebaseapp.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.google-analytics.com https://analytics.google.com",
      "media-src 'self' blob: data:",
      "worker-src 'self' blob:",
      "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; ");

    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Referrer-Policy",
            value: "no-referrer",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=(), payment=()",
          },
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
        ],
      },
      {
        source: "/images/demo/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withSerwist(nextConfig);

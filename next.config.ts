import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const useEmulators = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
const emulatorHost = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_HOST || "127.0.0.1";

/**
 * Content Security Policy. Scripts keep 'unsafe-inline' because pages are prerendered
 * (Cache Components) and Next.js inlines its bootstrap scripts; a nonce would force every
 * page to render per request. The other directives still block framing, plugin content,
 * foreign form targets and connections to anything but Firebase.
 */
function contentSecurityPolicy() {
  const firebase = [
    "https://*.firebaseio.com",
    "wss://*.firebaseio.com",
    "https://*.firebasedatabase.app",
    "wss://*.firebasedatabase.app",
    "https://identitytoolkit.googleapis.com",
    "https://securetoken.googleapis.com",
  ];
  const emulators = useEmulators
    ? [`http://${emulatorHost}:9099`, `http://${emulatorHost}:9000`, `ws://${emulatorHost}:9000`]
    : [];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // The Realtime Database SDK falls back to long-polling script tags when WebSockets are blocked.
    "script-src": ["'self'", "'unsafe-inline'", "https://*.firebaseio.com", ...(isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...firebase, ...emulators, ...(isDev ? ["ws:"] : [])],
    // Call recordings are fetched with the user's token and played from a blob URL.
    "media-src": ["'self'", "blob:"],
    // No third-party frames: Auth runs without the popup/redirect iframe (src/lib/firebase/client.ts).
    "frame-src": ["'self'"],
    "frame-ancestors": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    ...(isDev ? {} : { "upgrade-insecure-requests": [] }),
  };
  return Object.entries(directives)
    .map(([name, values]) => [name, ...values].join(" "))
    .join("; ");
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy() },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  // Supported by Netlify's OpenNext adapter (docs.netlify.com, "Next.js on Netlify").
  cacheComponents: true,
  // Partial Prefetching (Next.js 16.3+) is set explicitly so the build doesn't warn. `false` keeps
  // the per-link prefetching this app was built and tested with. Netlify doesn't yet document
  // support for App Shell prefetches; enable it only after checking a deploy preview.
  partialPrefetching: false,
  poweredByHeader: false,
  experimental: {
    // Every page under (app) renders in the browser behind the Firebase AuthGate, so the server
    // prerender never reaches those segments and default validation would only report them as
    // "dropped". Validate the segments that opt in with `export const instant = true` instead.
    instantInsights: { validationLevel: "manual-warning" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // API responses carry hotel data: never cache them in shared caches.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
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

export default nextConfig;

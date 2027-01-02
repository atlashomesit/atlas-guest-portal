import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import fs from "fs";
import { execSync } from "child_process";
import { randomBytes } from "crypto";

function resolveGuestBuildSha(): string {
  const fromEnv = (
    process.env.VITE_BUILD_SHA ||
    process.env.CF_PAGES_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    ""
  ).trim();
  if (fromEnv) return fromEnv.slice(0, 12);
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim() || "unknown";
  } catch {
    return "unknown";
  }
}
const GUEST_BUILD_SHA = resolveGuestBuildSha();
import { clampTransformWidth, isAllowedProxyImageUrl } from "./functions/_lib/guestImageProxy";

// Dev-server CSP (below) mirrors production's strict script-src (no 'unsafe-inline' — see
// xss-input-sanitization.e2e.spec.ts) so local Playwright security gates see the real policy.
// But @vitejs/plugin-react injects an inline preamble <script> (React Fast Refresh setup) into
// the dev HTML, and Vite's own HMR client script is inline too — a strict script-src with no
// 'unsafe-inline' blocks both, which throws "@vitejs/plugin-react can't detect preamble" on
// every page (the preamble script never runs) and cascades into every guest spec that loads the
// navbar. Fix: a CSP nonce, not 'unsafe-inline' — Vite stamps this onto every script tag it
// injects via `html.cspNonce`, and the nonce below is threaded into the dev CSP string so the
// browser allows exactly those tags and nothing else. Inert during `vite build` (the production
// CSP in public/_headers carries no nonce token, so a baked-in nonce attribute on the built
// index.html's script tag is simply ignored, not a real credential).
const devCspNonce = randomBytes(16).toString("base64");

const RUNTIME_CONFIG_PATH = path.resolve(import.meta.dirname, "public/.well-known/atlas-runtime-config.json");
const MANIFEST_PATH = path.resolve(import.meta.dirname, "public/manifest.webmanifest");
// Dev-server backend target for the vite proxy + dev runtime-config plugin.
// Resolved, in order: (1) VITE_API_PROXY_TARGET env (explicit override), then
// (2) the apiBaseUrl already written into atlas-runtime-config.json — non-default
// dev stacks set this (e.g. the WSL release-gate sandbox rewrites it to :5320),
// then (3) the :5120 default for normal local dev. This keeps Windows/local dev
// unchanged (committed config = :5120) while letting an alternate stack redirect
// the proxy without editing this file. Dev-only: neither the proxy nor
// devRuntimeConfigPlugin runs in a production build.
function resolveBackendTarget(): string {
  const override = (process.env.VITE_API_PROXY_TARGET || "").trim();
  if (override) return override;
  try {
    const cfg = JSON.parse(fs.readFileSync(RUNTIME_CONFIG_PATH, "utf-8")) as { apiBaseUrl?: string };
    if (cfg.apiBaseUrl && cfg.apiBaseUrl.trim()) return cfg.apiBaseUrl.trim();
  } catch {
    /* file missing/unreadable → fall through to default */
  }
  return "http://localhost:5120";
}
const BACKEND_TARGET = resolveBackendTarget();

/** In dev and local preview, serve runtime config with apiBaseUrl = BACKEND_TARGET (API only). */
function attachRuntimeConfigMiddleware(server: { middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => void } }) {
  server.middlewares.use((req, res, next) => {
    if (!req.url?.startsWith("/.well-known/atlas-runtime-config.json")) {
      return next();
    }
    let config: Record<string, unknown>;
    try {
      const raw = fs.readFileSync(RUNTIME_CONFIG_PATH, "utf-8");
      config = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return next();
    }
    config = { ...config, apiBaseUrl: BACKEND_TARGET };
    const mapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
    if (mapsKey) config.googleMapsApiKey = mapsKey;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(config));
  });
}

function devRuntimeConfigPlugin() {
  return {
    name: "dev-runtime-config",
    configureServer: attachRuntimeConfigMiddleware,
    configurePreviewServer: attachRuntimeConfigMiddleware,
  };
}

/**
 * TASK-7821: Vite dev & preview `/img?u=&w=` actually resizes with sharp (same allowlist as
 * `functions/img.ts`). A 302 to the blob would still ship the multi-MB original.
 */
function attachGuestImageProxyMiddleware(server: { middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => void } }) {
  server.middlewares.use((req, res, next) => {
    const rawUrl = req.url?.split("?")[0];
    if (rawUrl !== "/img") {
      return next();
    }
    void (async () => {
      try {
        const parsed = new URL(req.url ?? "", "http://local.invalid");
        const origin = (parsed.searchParams.get("u") ?? "").trim();
        if (!isAllowedProxyImageUrl(origin)) {
          res.statusCode = 400;
          res.end("Invalid image origin");
          return;
        }
        const width = clampTransformWidth(parsed.searchParams.get("w"));
        const upstream = await fetch(origin, { redirect: "manual" });
        if (upstream.status >= 300 && upstream.status < 400) {
          res.statusCode = 400;
          res.end("Redirected image origin is not allowed");
          return;
        }
        if (!upstream.ok) {
          res.statusCode = upstream.status === 404 ? 404 : 502;
          res.end("Image origin failed");
          return;
        }
        const contentType = upstream.headers.get("content-type") ?? "";
        const normalizedMime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
        if (!normalizedMime.startsWith("image/") || normalizedMime === "image/svg+xml" || normalizedMime.includes("xml")) {
          res.statusCode = 502;
          res.end("Origin did not return a safe raster image");
          return;
        }
        const bytes = Buffer.from(await upstream.arrayBuffer());
        const sharp = (await import("sharp")).default;
        const body = await sharp(bytes)
          .resize({ width, withoutEnlargement: true })
          .webp({ quality: 75 })
          .toBuffer();
        res.statusCode = 200;
        res.setHeader("Content-Type", "image/webp");
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        res.setHeader("X-Atlas-Image-Proxy", "1");
        res.setHeader("X-Atlas-Image-Width", String(width));
        res.end(body);
      } catch {
        res.statusCode = 502;
        res.end("Image origin unreachable");
      }
    })();
  });
}

function devGuestImageProxyPlugin() {
  return {
    name: "dev-guest-image-proxy",
    configureServer: attachGuestImageProxyMiddleware,
    configurePreviewServer: attachGuestImageProxyMiddleware,
  };
}

/**
 * Serve `/manifest.json` as an alias for `/manifest.webmanifest` with an
 * explicit `application/json` Content-Type. PWA tooling and several E2E
 * checks expect this canonical path; without the alias, Vite falls back to
 * the SPA's `index.html` and the response masquerades as `text/html`.
 */
function attachManifestJsonAliasMiddleware(server: { middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => void } }) {
  server.middlewares.use((req, res, next) => {
    const url = req.url?.split("?")[0];
    if (url !== "/manifest.json") {
      return next();
    }
    try {
      const raw = fs.readFileSync(MANIFEST_PATH, "utf-8");
      // Round-trip parse so we ship strict JSON (no comments / trailing commas).
      const parsed = JSON.parse(raw);
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.end(JSON.stringify(parsed));
    } catch {
      // Fall through to the default 404/SPA handler if the manifest is missing.
      return next();
    }
  });
}

function devManifestJsonAliasPlugin() {
  return {
    name: "dev-manifest-json-alias",
    configureServer: attachManifestJsonAliasMiddleware,
    configurePreviewServer: attachManifestJsonAliasMiddleware,
  };
}

/**
 * TASK-10299465 (b): production builds only. Adds `<script async src="/boot-prefetch.js">` first in <head> so the runtime-config request and the tenant
 * lookup start while the app's scripts download (see public/boot-prefetch.js and src/boot/earlyFetch.ts). `vite dev` and local E2E preview builds skip it
 * so local E2E requests and console stay identical to `vite dev`.
 */
function bootPrefetchScriptPlugin() {
  return {
    name: "boot-prefetch-script",
    apply: "build" as const,
    transformIndexHtml() {
      if (process.env.ATLAS_E2E_PREVIEW_BUILD === "1") return [];
      return [{ tag: "script", attrs: { src: "/boot-prefetch.js", async: true }, injectTo: "head-prepend" as const }];
    },
  };
}

const GUEST_PROXY_RULES = {
  "/tenants": { target: BACKEND_TARGET, changeOrigin: true, secure: false },
  "/listings": {
    target: BACKEND_TARGET,
    changeOrigin: true,
    secure: false,
    bypass: (req: { headers?: { accept?: string } }) =>
      req.headers?.accept?.includes("text/html") ? "/index.html" : undefined,
  },
  "/availability": { target: BACKEND_TARGET, changeOrigin: true, secure: false },
  "/bookings": { target: BACKEND_TARGET, changeOrigin: true, secure: false },
  "/api": { target: BACKEND_TARGET, changeOrigin: true, secure: false },
  "/properties": { target: BACKEND_TARGET, changeOrigin: true, secure: false },
  "/pricing": { target: BACKEND_TARGET, changeOrigin: true, secure: false },
};

const GUEST_SECURITY_HEADERS_BASE = {
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
};

export default defineConfig(({ command }) => ({
  plugins: [
    tailwindcss(),
    react(),
    devRuntimeConfigPlugin(),
    devGuestImageProxyPlugin(),
    devManifestJsonAliasPlugin(),
    bootPrefetchScriptPlugin(),
  ],
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  define: {
    "import.meta.env.VITE_BUILD_SHA": JSON.stringify(GUEST_BUILD_SHA),
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react-router", "react-router-dom"],
  },
  ...(command === "serve"
    ? {
        html: {
          // Stamps nonce="..." onto every <script> tag Vite itself injects (HMR client, the
          // React-refresh preamble) so they clear the strict script-src below without 'unsafe-inline'.
          cspNonce: devCspNonce,
        },
      }
    : {}),
  server: {
    port: 5174,
    /** Must stay 5174 — E2E and docs assume guest portal here; do not silently move to another port. */
    strictPort: true,
    allowedHosts: true,
    headers: {
      ...GUEST_SECURITY_HEADERS_BASE,
      // Mirror public/_headers CSP so local Playwright security gates see the same policy as Pages,
      // plus 'nonce-<devCspNonce>' in the two script directives ONLY (never 'unsafe-inline' — that
      // would trip xss-input-sanitization.e2e.spec.ts's "script-src must not include 'unsafe-inline'"
      // assertion) so Vite's own dev-mode inline scripts (see html.cspNonce above) are allowed. Also
      // widens img-src with the same "http://127.0.0.1:* http://localhost:*" already carved out for
      // connect-src below — production serves listing photos over https (matched by the plain
      // `https:` source-scheme already present), but local dev serves them straight off the dotnet
      // API over http, which `https:` does not cover; without this every listing photo 404s as a
      // CSP block (image-optimization.e2e.spec.ts, guest-listing-gallery, mobile-viewport-flows).
      // TASK-10164: `frame-ancestors https: http:` is LOCAL DEV ONLY so iframe embed work still
      // functions against Vite. Production/Pages clickjacking is set per-path in
      // functions/_middleware.ts — do not copy this permissive token into public/_headers.
      // NOTE: keep this CSP header entry FIRST in the file as an inline template literal with `${devCspNonce}`,
      // because atlas-e2e/scripts/check-guest-csp-parity.cjs regex-parses the first CSP key in vite.config.ts.
      "Content-Security-Policy": `default-src 'self'; object-src 'none'; base-uri 'self'; script-src 'self' 'nonce-${devCspNonce}' https://checkout.razorpay.com https://api.razorpay.com https://*.razorpay.com https://static.cloudflareinsights.com https://maps.googleapis.com https://connect.facebook.net https://www.googletagmanager.com; script-src-elem 'self' 'nonce-${devCspNonce}' https://checkout.razorpay.com https://api.razorpay.com https://*.razorpay.com https://static.cloudflareinsights.com https://maps.googleapis.com https://connect.facebook.net https://www.googletagmanager.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: http://127.0.0.1:* http://localhost:* https://maps.gstatic.com https://*.googleapis.com; connect-src 'self' http://127.0.0.1:* http://localhost:* https://checkout.razorpay.com https://api.razorpay.com https://*.razorpay.com https://cloudflareinsights.com https://api.atlaspms.in https://atlas-homes-api-dev-lx.azurewebsites.net https://qaapi.atlaspms.in https://maps.googleapis.com https://*.googleapis.com https://www.facebook.com https://connect.facebook.net https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://api.open-meteo.com; frame-src https://checkout.razorpay.com https://api.razorpay.com https://*.razorpay.com https://www.google.com https://www.google.com/maps https://maps.googleapis.com; frame-ancestors https: http:`,
    },
    proxy: GUEST_PROXY_RULES,
  },
  preview: {
    port: 5174,
    strictPort: true,
    allowedHosts: true,
    headers: {
      ...GUEST_SECURITY_HEADERS_BASE,
      "Content-Security-Policy":
        "default-src 'self'; object-src 'none'; base-uri 'self'; script-src 'self' https://checkout.razorpay.com https://api.razorpay.com https://*.razorpay.com https://static.cloudflareinsights.com https://maps.googleapis.com https://connect.facebook.net https://www.googletagmanager.com; script-src-elem 'self' https://checkout.razorpay.com https://api.razorpay.com https://*.razorpay.com https://static.cloudflareinsights.com https://maps.googleapis.com https://connect.facebook.net https://www.googletagmanager.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: http://127.0.0.1:* http://localhost:* https://maps.gstatic.com https://*.googleapis.com; connect-src 'self' http://127.0.0.1:* http://localhost:* https://checkout.razorpay.com https://api.razorpay.com https://*.razorpay.com https://cloudflareinsights.com https://api.atlaspms.in https://atlas-homes-api-dev-lx.azurewebsites.net https://qaapi.atlaspms.in https://maps.googleapis.com https://*.googleapis.com https://www.facebook.com https://connect.facebook.net https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://api.open-meteo.com; frame-src https://checkout.razorpay.com https://api.razorpay.com https://*.razorpay.com https://www.google.com https://www.google.com/maps https://maps.googleapis.com; frame-ancestors https: http:",
    },
    proxy: GUEST_PROXY_RULES,
  },
  build: {
    outDir: process.env.ATLAS_E2E_OUT_DIR?.trim() || "dist",
    modulePreload: {
      polyfill: false,
    },
    rollupOptions: {
      output: {
        // TASK-10299465: with the old manualChunks function Rolldown pulled shared code (React itself) INTO the "maps" and "markdown"
        // chunks, so the entry file imported both statically and every page, the home page included, downloaded 200 KB of
        // map code and 115 KB of markdown code it never uses. includeDependenciesRecursively:false keeps each route-only group to
        // its own modules, and the shared code stays in "vendor" (TASK-7839: one vendor chunk, not 10 tiny splits).
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            // Heavy, route-level only: keep off the homepage graph.
            { name: "maps", test: /node_modules[/\\](leaflet|react-leaflet|@react-leaflet)/, priority: 30 },
            { name: "markdown", test: /node_modules[/\\](react-markdown|remark-[^/\\]+|rehype-[^/\\]+|unified|mdast-[^/\\]+|micromark[^/\\]*|hast-[^/\\]+|unist-[^/\\]+|vfile[^/\\]*|decode-named-character-reference|character-entities[^/\\]*|property-information|space-separated-tokens|comma-separated-tokens|trim-lines|trough|bail|devlop|estree-util-[^/\\]+|html-url-attributes|style-to-[^/\\]+|inline-style-parser|is-plain-obj|ccount|markdown-table|longest-streak|zwitch)[/\\]/, priority: 30 },
            { name: "payment", test: /node_modules[/\\](axios|qrcode\.react)[/\\]/, priority: 30 },
            // Route-only / dynamically-imported libraries: keep out of the monolithic boot vendor chunk.
            { name: "carousel", test: /node_modules[/\\]swiper[/\\]/, priority: 30 },
            { name: "panorama", test: /node_modules[/\\]pannellum[/\\]/, priority: 30 },
            { name: "datepicker", test: /node_modules[/\\]react-date-range[/\\]/, priority: 30 },
            { name: "phone", test: /node_modules[/\\]libphonenumber-js[/\\]/, priority: 30 },
            { name: "motion", test: /node_modules[/\\](framer-motion|motion-dom|motion-utils)[/\\]/, priority: 30 },
            { name: "vendor", test: /node_modules/, priority: 10 },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
  },
}));

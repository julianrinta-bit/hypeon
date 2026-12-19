import type { NextConfig } from 'next'

// Velite build integration (Turbopack-compatible)
// Must use top-level import pattern — webpack plugin does NOT work with --turbo
// clean: false avoids race condition where Turbopack resolves modules
// before velite finishes re-writing files after cleaning
const isDev = process.argv.indexOf('dev') !== -1
const isBuild = process.argv.indexOf('build') !== -1
if (!process.env.VELITE_STARTED && (isDev || isBuild)) {
  process.env.VELITE_STARTED = '1'
  import('velite').then(m => m.build({ watch: isDev, clean: false }))
}

/**
 * Cabeceras de seguridad. El 2026-12-19 el sitio no mandaba NINGUNA: se midió con
 * `curl -sI https://hypeon.media` y sólo venían las de Next y nginx, incluida `X-Powered-By`,
 * que regala la pila a cualquiera que mire.
 *
 * Lo que tapa cada una, en orden de lo que de verdad importa aquí:
 *  - frame-ancestors / X-Frame-Options: nadie puede meter la página en un iframe suyo y poner una
 *    capa encima para que el visitante crea que rellena nuestro formulario de leads.
 *  - nosniff: el navegador no adivina el tipo de un fichero; un .txt subido no se ejecuta como JS.
 *  - Referrer-Policy: nuestra URL con sus parámetros no viaja a terceros.
 *  - Permissions-Policy: cámara, micrófono y ubicación apagados, que no se usan en ninguna página.
 *  - HSTS: el navegador no vuelve a intentar http.
 *
 * NO se pone Content-Security-Policy todavía, y eso es deliberado: una CSP mal puesta rompe el
 * sitio en silencio (analítica, fuentes, imágenes de YouTube) y se mide página por página, no se
 * adivina. Queda anotado como el paso siguiente.
 */
const CABECERAS = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: CABECERAS }]
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'img.youtube.com' },
      { protocol: 'https', hostname: 'i.ytimg.com' },
    ],
  },
}

export default nextConfig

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
/**
 * La CSP, medida contra las páginas reales el 2026-12-19 (portada, /chat, /blog, /call, /ads):
 * los únicos orígenes externos que el sitio carga son Microsoft Clarity y el píxel de Meta.
 * No hay iframes y las fuentes son locales (next/font/google las descarga en el build).
 *
 * `'unsafe-inline'` en script-src es deliberado y hay que entender por qué: Next inyecta su
 * payload de hidratación como script inline, y Clarity y el píxel también son bloques inline.
 * La alternativa son nonces, que obligan a renderizar cada página en el momento y tirarían por
 * tierra el cacheado estático de todo el sitio. Con 'unsafe-inline' se pierde la defensa contra
 * un script inyectado inline, pero SÍ se bloquea cargar un script desde un dominio ajeno, que es
 * la forma habitual de un ataque de este tipo.
 *
 * Salió primero como `-Report-Only` y se comprobó con un navegador real en las cinco páginas
 * (portada, /chat, /blog, /call, /ads): una sola violación, el píxel de Clarity hacia c.bing.com,
 * que está añadido abajo. Activa desde el 2026-12-19 con cero violaciones medidas.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.clarity.ms https://*.clarity.ms https://connect.facebook.net",
  "style-src 'self' 'unsafe-inline'",
  // c.bing.com: Clarity redirige su pixel de sincronizacion de identidad ahi. No se deduce del
  // codigo: aparecio al cargar la portada en un navegador de verdad con la CSP en modo informe.
  "img-src 'self' data: blob: https://img.youtube.com https://i.ytimg.com https://*.clarity.ms https://c.bing.com https://www.facebook.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.clarity.ms https://www.facebook.com https://connect.facebook.net",
  "frame-src 'none'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join('; ')

const CABECERAS = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: CSP },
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

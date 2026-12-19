import { NextRequest, NextResponse } from 'next/server';
import { ADS_COOKIE, mismoSecreto, tokenEsperado } from '@/lib/ads-guard';

/**
 * Cortafuegos de entrada. Corre ANTES que cualquier ruta.
 *
 * Nació la madrugada del 2026-12-19. Alguien llamó a /api/chat cuatro veces en siete minutos desde
 * 68.164.180.177 (Hasan Host, Montreal), sin pasar por la web, con test@example.com,
 * victim@example.com y x@y.com, ajustando el sessionId entre intentos hasta pasar la validación de
 * formato. Cada llamada dispara un correo a admin@hypeon.media.
 *
 * ⚠️ Nació cubriendo SOLO `/api/:path*`, y eso era media puerta: el chat, el analizador y el
 * formulario de la web no van por `/api`, van por SERVER ACTIONS, que son POST a la propia ruta de
 * la página. Una IP bloqueada seguía pudiendo usar el sitio entero por el camino normal. Hoy el
 * matcher cubre todo menos los estáticos.
 *
 * La lista vive aquí, en el código, y no en un panel: así viaja con el repositorio, se revisa en un
 * commit y cualquiera entiende por qué está cada entrada.
 */
const IPS_BLOQUEADAS = new Set<string>([
  '68.164.180.177', // 2026-12-19, sondeo de /api/chat descrito arriba
]);

function ipDe(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown'
  );
}

export function middleware(req: NextRequest): NextResponse {
  if (IPS_BLOQUEADAS.has(ipDe(req))) {
    // 403 seco, sin cuerpo ni pista de por qué: a quien sondea no se le explica nada.
    return new NextResponse(null, { status: 403 });
  }

  // El panel de anuncios se cierra aquí, antes de renderizar nada. La comprobación que había
  // vivía en un useEffect del navegador, que no es una comprobación.
  if (req.nextUrl.pathname.startsWith('/ads/dashboard')) {
    const esperado = tokenEsperado();
    const valor = req.cookies.get(ADS_COOKIE)?.value;
    if (!esperado || !valor || !mismoSecreto(valor, esperado)) {
      return NextResponse.redirect(new URL('/ads', req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|css|js|woff|woff2|txt|xml)$).*)'],
};

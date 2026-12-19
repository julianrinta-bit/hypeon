import { NextRequest, NextResponse } from 'next/server';

/**
 * Cortafuegos de entrada. Corre ANTES que cualquier ruta, así que una IP bloqueada no llega a
 * ejecutar nada nuestro: ni el chat, ni el analizador, ni el formulario.
 *
 * Nació la madrugada del 2026-12-19. Alguien llamó a /api/chat cuatro veces en siete minutos desde
 * 68.164.180.177 (Hasan Host, Montreal), sin pasar por la web, con test@example.com,
 * victim@example.com y x@y.com, ajustando el sessionId entre intentos hasta pasar la validación de
 * formato. Cada llamada dispara un correo a admin@hypeon.media.
 *
 * La lista vive aquí, en el código, y no en el panel de Vercel, por una razón: así viaja con el
 * repositorio, se revisa en un commit y cualquiera entiende por qué está cada entrada. Si algún día
 * hay que aguantar un volumen que haga daño de verdad, el escalón siguiente es el WAF de Vercel,
 * que corta antes de consumir función.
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
  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*'],
};

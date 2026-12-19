/**
 * Un destino de redirección que no se puede sacar de nuestro dominio.
 *
 * El 2026-12-19 se midió que `/api/track/click?dest=https://evil.com` redirigía a evil.com:
 * `new URL(dest, origin)` devuelve el dominio ajeno cuando `dest` trae esquema propio, y lo mismo
 * con `//evil.com`. Eso es una redirección abierta, y es grave por DÓNDE vive: ese enlace va dentro
 * de los correos en frío que mandamos, así que el patrón de la URL ya está en manos de terceros.
 * Con él, un correo de phishing puede llevar un enlace que empieza por hypeon.media.
 *
 * La regla: sólo una ruta relativa de este sitio. Una barra al principio, nunca dos (eso es
 * protocolo relativo), nada de esquema, nada de backslash (que algunos navegadores leen como barra).
 */
export function rutaInternaSegura(valor: string | null, porDefecto = '/call'): string {
  if (!valor) return porDefecto;
  const v = valor.trim();
  if (!v.startsWith('/')) return porDefecto;
  if (v.startsWith('//') || v.startsWith('/\\')) return porDefecto;
  if (v.includes('\\')) return porDefecto;
  if (/^\/[a-z0-9+.-]*:/i.test(v)) return porDefecto;
  return v;
}

/**
 * El origen PÚBLICO de una petición, para construir un enlace que va a salir hacia fuera.
 *
 * `request.nextUrl.origin` NO sirve para esto: detrás de nginx devuelve `https://localhost:3400`,
 * que es donde escucha el proceso. Medido el 2026-12-19 contra producción — y el fallo es anterior
 * a esa fecha, venía en el código desde siempre: significa que el enlace de clic de los correos en
 * frío devolvía a los destinatarios a `localhost`. nginx pasa `Host` y `X-Forwarded-Proto`, no
 * `X-Forwarded-Host`, así que se leen los dos en ese orden y se descarta cualquier host local.
 */
export function origenPublico(headers: Headers): string {
  const host = headers.get('x-forwarded-host') ?? headers.get('host');
  const proto = headers.get('x-forwarded-proto') ?? 'https';
  if (host && !/^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(host)) return `${proto}://${host}`;
  return 'https://hypeon.media';
}

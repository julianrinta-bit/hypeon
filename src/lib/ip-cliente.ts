/**
 * La IP del cliente. Un solo sitio, porque hasta el 2026-12-19 cada fichero la deducía por su
 * cuenta y todos de la misma forma equivocada.
 *
 * ⛔ `x-forwarded-for.split(',')[0]` es LA FORMA INCORRECTA, y costó el ataque de ese día.
 * nginx manda la cabecera con `$proxy_add_x_forwarded_for`, que AÑADE la IP real al final de lo
 * que envió el cliente: el PRIMER elemento lo escribe quien llama. Aquella mañana entraron 61
 * leads en dos minutos con IPs `10.3.49.1`, `10.3.50.1`, `10.3.51.1`…, una inventada por
 * petición, así que todos los topes "por IP" contaban una IP distinta cada vez y ninguno limitó
 * nada. El bloqueo de IP del middleware se saltaba igual de fácil.
 *
 * El orden correcto, con exactamente un proxy delante:
 *   1. `x-real-ip`, que nginx pone desde `$remote_addr`. El cliente no puede falsificarla.
 *   2. el ÚLTIMO elemento de `x-forwarded-for`, que es el que añadió nuestro propio proxy.
 *   3. `unknown`.
 *
 * ⚠️ Esto SOLO es cierto mientras el proceso no escuche en internet. Ese día escuchaba en
 * `*:3400` sin cortafuegos, el atacante habló directo con Next sin pasar por nginx, y entonces no
 * hay ninguna cabecera fiable: ni siquiera existe `x-real-ip`. Por eso el proceso escucha en
 * 127.0.0.1 desde ese día, y por eso esa decisión y esta función se sostienen la una a la otra.
 * Si alguien vuelve a abrir el puerto, esta función vuelve a ser falsificable.
 */
export function ipDelCliente(headers: Headers): string {
  const real = headers.get('x-real-ip')?.trim();
  if (real) return real;

  const cadena = headers.get('x-forwarded-for');
  if (cadena) {
    const partes = cadena.split(',').map(s => s.trim()).filter(Boolean);
    if (partes.length > 0) return partes[partes.length - 1];
  }

  return 'unknown';
}

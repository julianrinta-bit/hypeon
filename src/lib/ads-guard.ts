import { cookies } from 'next/headers';

/**
 * La única compuerta del panel de anuncios.
 *
 * Hasta el 2026-12-19 el panel no tenía ninguna: la página comprobaba en el NAVEGADOR que
 * existiera una cookie llamada `ads_auth` —sin mirar su valor, y sin `httpOnly`— y las siete
 * acciones de servidor que operan la cuenta de Meta no comprobaban nada. Con eso, un
 * `document.cookie = 'ads_auth=x'` abría el panel, y una llamada directa a la acción de servidor
 * (su id viaja en el bundle del cliente) ni siquiera necesitaba la cookie: `createFullCampaign`
 * crea una campaña real y gasta dinero real.
 *
 * Ahora la cookie es `httpOnly` y su valor tiene que ser exactamente ADS_DASHBOARD_TOKEN, que
 * vive solo en el entorno del servidor y nunca llega al navegador. La comparación es de tiempo
 * constante para no filtrar el token carácter a carácter.
 *
 * FALLA CERRADO: sin ADS_DASHBOARD_TOKEN en el entorno, nadie entra. Un panel que se abre solo
 * porque falta una variable es peor que un panel caído.
 */
export const ADS_COOKIE = 'ads_auth';

export function mismoSecreto(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function tokenEsperado(): string | null {
  const t = process.env.ADS_DASHBOARD_TOKEN;
  return t && t.length >= 24 ? t : null;
}

/** Lanza si quien llama no está autenticado. Se usa desde las acciones de servidor. */
export async function exigirAdsAuth(): Promise<void> {
  const esperado = tokenEsperado();
  if (!esperado) throw new Error('Unauthorized');
  const valor = (await cookies()).get(ADS_COOKIE)?.value;
  if (!valor || !mismoSecreto(valor, esperado)) throw new Error('Unauthorized');
}

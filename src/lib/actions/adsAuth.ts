'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADS_COOKIE, mismoSecreto, tokenEsperado } from '@/lib/ads-guard';

/**
 * Entrada al panel de anuncios.
 *
 * Dos cosas cambiaron el 2026-12-19, y las dos eran agujeros:
 *  - La contraseña ya NO tiene valor por defecto. Antes, si faltaba la variable de entorno, valía
 *    `hypeon2026`, escrita en el repositorio.
 *  - La cookie ya no vale `true`: vale el token del servidor, y es `httpOnly`, así que el
 *    navegador no puede leerla ni fabricarla.
 */
export async function loginAds(formData: FormData) {
  const password = String(formData.get('password') ?? '');
  const expected = process.env.ADS_DASHBOARD_PASSWORD;
  const token = tokenEsperado();

  // Falla cerrado: sin configuración no se entra, y no se dice por qué.
  if (!expected || !token) return { error: 'Invalid password' };
  if (!mismoSecreto(password, expected)) return { error: 'Invalid password' };

  const cookieStore = await cookies();
  cookieStore.set(ADS_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 60 * 60 * 24,
    path: '/',
  });

  redirect('/ads/dashboard');
}

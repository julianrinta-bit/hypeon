import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/track/session — actualiza scroll y tiempo en el sitio de una sesión de visitante.
 *
 * Tope por IP puesto el 2026-12-19: escribe sin autenticar con la clave de servicio, así que sin
 * tope cualquiera puede inundar `visitor_sessions`. El `session_id` es un uuid, que no se adivina,
 * y por eso el riesgo no era tocar la fila de otro sino el volumen. 120/hora cubre de sobra una
 * sesión real (el cliente manda una actualización cada pocos segundos como mucho).
 */
export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      ?? req.headers.get('x-real-ip')
      ?? 'unknown';

    if (!checkRateLimit(`track:session:${ip}`, { maxRequests: 120, windowMs: 3_600_000 }).allowed) {
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    const body = await req.json();
    const { session_id, max_scroll_pct, time_on_site_s } = body;

    if (
      typeof session_id !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(session_id) ||
      typeof max_scroll_pct !== 'number' ||
      typeof time_on_site_s !== 'number' ||
      !Number.isFinite(max_scroll_pct) ||
      !Number.isFinite(time_on_site_s)
    ) {
      return NextResponse.json({ error: 'Invalid data' }, { status: 400 });
    }

    await getSupabaseAdmin()
      .from('visitor_sessions')
      .update({
        max_scroll_pct: Math.min(100, Math.max(0, Math.round(max_scroll_pct))),
        time_on_site_s: Math.max(0, Math.round(time_on_site_s)),
      })
      .eq('id', session_id);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

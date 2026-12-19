/**
 * GET /api/track/click?id=meetkevin&cta=cta2-realignment-plan&dest=/call&eid=uuid
 *
 * Email CTA click tracking endpoint.
 * Writes to BOTH Supabase projects, then redirects.
 *
 * Query params:
 *   id   — prospect identifier
 *   cta  — CTA identifier
 *   dest — destination path (default: /call) — SOLO rutas internas, ver rutaInternaSegura
 *   eid  — prospector_emails.id (optional, for Units FK)
 *
 * Dos cerrojos puestos el 2026-12-19:
 *   1. `dest` ya no puede sacar al visitante del dominio (era una redirección abierta).
 *   2. Tope por IP. Esta ruta escribe sin autenticar en DOS bases de producción, una de ellas el
 *      CRM de Units; su URL viaja dentro de correos, así que es pública por diseño. El tope es
 *      generoso a propósito: una pasarela de correo corporativa comparte IP entre mucha gente.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase";
import { checkRateLimit } from "@/lib/rate-limit";
import { rutaInternaSegura, origenPublico } from "@/lib/destino-seguro";

export async function GET(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? request.headers.get("x-real-ip")
    ?? "unknown";

  const dest = rutaInternaSegura(request.nextUrl.searchParams.get("dest"));

  // Si se pasa del tope, el visitante sigue llegando a su destino: lo que se deja de hacer es
  // ESCRIBIR. Un enlace de un correo nunca debe romperse por nuestra contabilidad.
  const dentro = checkRateLimit(`track:click:${ip}`, { maxRequests: 60, windowMs: 3_600_000 }).allowed;

  if (dentro) {
    const supabaseHypeon = getSupabaseAdmin();

    const unitsUrl = process.env.UNITS_SUPABASE_URL;
    const unitsKey = process.env.UNITS_SUPABASE_SERVICE_KEY;
    // Units DB uses a different project — untyped client is acceptable here
    // since Units has its own schema and we're only writing a simple tracking row
    const supabaseUnits = unitsUrl && unitsKey ? createClient(unitsUrl, unitsKey) : null;

    const id = request.nextUrl.searchParams.get("id")?.slice(0, 120) ?? "unknown";
    const cta = request.nextUrl.searchParams.get("cta")?.slice(0, 120) ?? "unknown";
    const emailId = request.nextUrl.searchParams.get("eid")?.slice(0, 64) ?? null;
    const ua = request.headers.get("user-agent") ?? "unknown";

    const row = {
      event_type: "click",
      prospect_id: id,
      campaign: "audit",
      cta,
      email_id: emailId,
      ip_address: ip,
      user_agent: ua.slice(0, 200),
    };

    // Write to both — await at least one for reliability
    const writes = [
      supabaseHypeon.from("email_tracking_events").insert(row),
    ];

    if (supabaseUnits) {
      writes.push(
        supabaseUnits.from("email_tracking_events").insert({
          ...row,
          tenant_id: process.env.UNITS_TENANT_ID ?? null,
        }),
      );
    }

    await Promise.allSettled(writes);
  }

  const redirectUrl = new URL(dest, origenPublico(request.headers));
  redirectUrl.searchParams.set("utm_source", "audit");
  redirectUrl.searchParams.set("utm_medium", "email");
  redirectUrl.searchParams.set("utm_campaign", request.nextUrl.searchParams.get("id")?.slice(0, 120) ?? "unknown");
  redirectUrl.searchParams.set("utm_content", request.nextUrl.searchParams.get("cta")?.slice(0, 120) ?? "unknown");

  return NextResponse.redirect(redirectUrl.toString(), 302);
}

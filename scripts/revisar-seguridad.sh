#!/bin/bash
# ─────────────────────────────────────────────────────────────────────────────
# revisar-seguridad.sh — la revisión del sitio, hecha por una máquina y no de memoria.
#
# POR QUÉ EXISTE. El 2026-12-19 se tapó un agujero del chat, se reportó como tapado, y el arreglo
# estaba sólo en git: producción llevaba dos meses en otro commit. Horas después entraron 61 leads
# falsos en dos minutos, porque el proceso escuchaba en *:3400 sin cortafuegos y el atacante habló
# directo con Next, sin pasar por nginx. Julian: "¿no existe un checklist para revisar los puertos
# o lo que sea que esté pasando?". No existía. Esto es eso.
#
# La regla que lo gobierna: NADA se da por bueno porque esté escrito en el código. Cada línea de
# aquí PREGUNTA al sistema que de verdad responde — el servidor, el puerto desde internet, la
# cabecera que llega al navegador, la base de datos con la clave pública.
#
#   bash scripts/revisar-seguridad.sh
#
# LO QUE NO MIRA, y hay que saberlo: no audita dependencias (npm audit), no revisa el código en
# busca de inyección, no prueba los formularios con datos maliciosos, y no vigila nada en continuo.
# Es una foto del perímetro, no un pentest.
# ─────────────────────────────────────────────────────────────────────────────
set -uo pipefail

SERVIDOR=root@167.172.246.198
IP_SERVIDOR=167.172.246.198
SITIO=https://hypeon.media
RUTA_REMOTA=/opt/hypeon-website
PUERTO_APP=3400

ok=0; mal=0; avisos=0
PASA() { printf '  \033[32m✓\033[0m %s\n' "$1"; ok=$((ok+1)); }
FALLA() { printf '  \033[31m✗ %s\033[0m\n' "$1"; mal=$((mal+1)); }
AVISO() { printf '  \033[33m!\033[0m %s\n' "$1"; avisos=$((avisos+1)); }
TITULO() { printf '\n\033[1m%s\033[0m\n' "$1"; }

printf '\033[1mRevisión de seguridad — %s\033[0m\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')"

# ── 1. Lo que corre de verdad ────────────────────────────────────────────────
TITULO "1. Producción corre lo que creemos"
LOCAL=$(git rev-parse --short HEAD 2>/dev/null)
REMOTO=$(ssh -o ConnectTimeout=10 "$SERVIDOR" "cd $RUTA_REMOTA && git rev-parse --short HEAD" 2>/dev/null)
if [ -z "$REMOTO" ]; then
  FALLA "no se pudo preguntar al servidor qué commit corre (¿SSH caído?)"
elif [ "$LOCAL" = "$REMOTO" ]; then
  PASA "servidor y repositorio en el mismo commit ($REMOTO)"
else
  FALLA "el servidor corre $REMOTO y aquí hay $LOCAL — un arreglo en git NO es un arreglo desplegado"
fi

# ── 2. El perímetro ──────────────────────────────────────────────────────────
TITULO "2. Puertos abiertos a internet"
# Sólo 22, 80 y 443. Cualquier otro puerto abierto es un hallazgo.
#
# El 19-dic había dos de más. El 3400 era el proceso de Next, por donde entró el ataque. Y el 8080
# era `orbit-pdfs`, con `autoindex on` sobre /root/pdfs: un listado abierto con los 17 CV y cartas
# de presentación de Julian, navegables y descargables por cualquiera. Ese día se apagó primero
# sólo el listado, y fue un arreglo a medias que él cazó en un segundo — sin listado, el que supiera
# la URL exacta seguía bajándose el fichero. El vhost entero quedó retirado
# (respaldo en /etc/nginx/respaldos/). Los ficheros siguen en /root/pdfs, sin servir.
ESPERADOS=" 22 80 443 "
ABIERTOS=""
for p in 21 22 25 80 110 143 443 465 587 631 993 1433 2375 3000 3100 3200 3300 3400 5432 5900 6379 8080 8081 8443 9000 9090 11211 27017; do
  timeout 3 bash -c "echo > /dev/tcp/$IP_SERVIDOR/$p" 2>/dev/null && ABIERTOS="$ABIERTOS $p"
done
for p in $ABIERTOS; do
  case "$ESPERADOS" in
    *" $p "*) PASA "puerto $p abierto (esperado)" ;;
    *) FALLA "puerto $p ABIERTO y no está en la lista de esperados — mira qué lo escucha: ssh $SERVIDOR 'ss -lntp | grep $p'" ;;
  esac
done
# Un listado de directorio abierto entrega ficheros que nadie decidió publicar.
for p in $ABIERTOS; do
  case " $p " in " 80 "|" 443 "|" 22 ") continue ;; esac
  if curl -s --max-time 8 "http://$IP_SERVIDOR:$p/" | grep -q "<title>Index of"; then
    FALLA "el puerto $p sirve un LISTADO DE DIRECTORIO abierto: cualquiera navega y descarga (autoindex off en su vhost)"
  fi
done
case "$ABIERTOS" in
  *" $PUERTO_APP "*) FALLA "el puerto de la aplicación ($PUERTO_APP) responde desde internet: se puede saltar nginx entero. Arreglo: 'next start -H 127.0.0.1'" ;;
  *) PASA "el puerto de la aplicación ($PUERTO_APP) NO responde desde internet" ;;
esac

TITULO "3. El proceso escucha sólo en loopback"
ESCUCHA=$(ssh -o ConnectTimeout=10 "$SERVIDOR" "ss -lntp 2>/dev/null | grep ':$PUERTO_APP ' | awk '{print \$4}'" 2>/dev/null)
case "$ESCUCHA" in
  127.0.0.1:*) PASA "escucha en $ESCUCHA" ;;
  "")          FALLA "nada escucha en el puerto $PUERTO_APP — ¿está caído el proceso?" ;;
  *)           FALLA "escucha en $ESCUCHA, o sea en todas las interfaces" ;;
esac

TITULO "4. Cortafuegos"
UFW=$(ssh -o ConnectTimeout=10 "$SERVIDOR" 'ufw status 2>/dev/null | head -1' 2>/dev/null)
REGLAS=$(ssh -o ConnectTimeout=10 "$SERVIDOR" 'iptables -S INPUT 2>/dev/null | grep -vc "^-P"' 2>/dev/null)
# ⚠️ `grep -i active` encuentra también "inactive" y dio un falso PASA la primera vez que corrió
# esto. Se compara la palabra exacta.
if echo "$UFW" | grep -qiE '^Status:[[:space:]]*active'; then
  PASA "ufw activo"
elif [ "${REGLAS:-0}" -gt 0 ] 2>/dev/null; then
  PASA "sin ufw pero hay $REGLAS reglas en iptables"
else
  AVISO "no hay cortafuegos (ufw inactivo, iptables sin reglas). Hoy no hace falta porque sólo escuchan los puertos correctos, pero es la única red debajo"
fi

# ── 5. Lo que llega al navegador ─────────────────────────────────────────────
TITULO "5. Cabeceras de seguridad"
CAB=$(curl -sI --max-time 15 "$SITIO")
for h in "content-security-policy" "x-frame-options" "x-content-type-options" "referrer-policy" "strict-transport-security"; do
  echo "$CAB" | grep -qi "^$h" && PASA "$h presente" || FALLA "$h AUSENTE"
done
echo "$CAB" | grep -qi "^x-powered-by" && AVISO "x-powered-by regala la pila (poweredByHeader: false en next.config)" || PASA "x-powered-by no se manda"
echo "$CAB" | grep -qi "report-only" && AVISO "la CSP va en modo informe: avisa pero no bloquea" || true

# ── 6. La base de datos con la clave pública ─────────────────────────────────
TITULO "6. Ninguna tabla se lee con la clave pública"
ANON=$(ssh -o ConnectTimeout=10 "$SERVIDOR" "grep '^NEXT_PUBLIC_SUPABASE_ANON_KEY=' $RUTA_REMOTA/.env.local | cut -d= -f2-" 2>/dev/null | tr -d '"'"'"' \r\n')
URL_SB=$(ssh -o ConnectTimeout=10 "$SERVIDOR" "grep '^NEXT_PUBLIC_SUPABASE_URL=' $RUTA_REMOTA/.env.local | cut -d= -f2-" 2>/dev/null | tr -d '"'"'"' \r\n')
if [ -z "$ANON" ] || [ -z "$URL_SB" ]; then
  FALLA "no se pudieron leer las credenciales públicas del servidor"
else
  # Ojo: SIN 'Accept-Profile: public' la API responde PGRST205 y parece protegida sin estarlo.
  for t in channel_scans chat_leads leads profiles visitor_sessions valid_promo_codes tm_theory_ledger_summary; do
    N=$(curl -s --max-time 12 "$URL_SB/rest/v1/$t?select=*&limit=50" \
        -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Accept-Profile: public" \
        | python3 -c 'import sys,json
try:
  d=json.load(sys.stdin); print(len(d) if isinstance(d,list) else "bloqueada")
except Exception: print("ilegible")' 2>/dev/null)
    case "$N" in
      0|bloqueada) PASA "$t no entrega nada ($N)" ;;
      ilegible)    AVISO "$t: respuesta ilegible, míralo a mano" ;;
      *)           FALLA "$t ENTREGA $N filas a cualquiera con la clave pública" ;;
    esac
  done
fi

# ── 7. Las puertas de la aplicación ──────────────────────────────────────────
TITULO "7. Las puertas de la aplicación"
C=$(curl -s -o /dev/null -w '%{http_code}' --max-redirs 0 --max-time 15 -H "Cookie: ads_auth=true" "$SITIO/ads/dashboard")
[ "$C" = "307" ] || [ "$C" = "302" ] && PASA "el panel de anuncios rechaza una cookie falsificada ($C)" || FALLA "el panel de anuncios responde $C a una cookie falsificada: debería redirigir a /ads"

D=$(curl -s -o /dev/null -w '%{redirect_url}' --max-redirs 0 --max-time 15 "$SITIO/api/track/click?id=revision&cta=revision&dest=https://example.org")
case "$D" in
  https://hypeon.media/*) PASA "el enlace de clic no se deja sacar del dominio" ;;
  *example.org*)          FALLA "REDIRECCIÓN ABIERTA: dest= lleva a $D" ;;
  *)                      AVISO "el enlace de clic devolvió '$D', míralo a mano" ;;
esac

TITULO "8. La IP del cliente se deduce bien"
# Busca la LECTURA de la cabecera, no la palabra: si no, los comentarios que explican el fallo
# cuentan como el fallo, y eso pasó la primera vez que corrió esto.
CRUDO=$(grep -rlnE "get\((['\"])x-forwarded-for\1\)" src/ 2>/dev/null | grep -v "ip-cliente.ts" | wc -l | tr -d ' ')
[ "$CRUDO" = "0" ] && PASA "ningún fichero lee x-forwarded-for por su cuenta" \
  || FALLA "$CRUDO fichero(s) leen x-forwarded-for directamente: el PRIMER elemento lo escribe quien llama. Usa ipDelCliente()"

TITULO "9. Secretos"
PERM=$(ssh -o ConnectTimeout=10 "$SERVIDOR" "stat -c %a $RUTA_REMOTA/.env.local" 2>/dev/null)
[ "$PERM" = "600" ] && PASA ".env.local en 600" || FALLA ".env.local en ${PERM:-?}, debería ser 600"
grep -q "^\.env" .gitignore 2>/dev/null && PASA ".env ignorado por git" || FALLA ".env NO está en .gitignore"
PUB=$(grep -rn "NEXT_PUBLIC_" src/ 2>/dev/null | grep -icE "service_role|secret|private" || true)
[ "${PUB:-0}" = "0" ] && PASA "ninguna clave de servicio expuesta como NEXT_PUBLIC_" || FALLA "hay $PUB referencias sospechosas a NEXT_PUBLIC_ con secretos"

TITULO "10. Copias del sitio fuera de nuestro control"
V=$(curl -s -o /dev/null -w '%{http_code}' --max-time 12 https://hypeon-website.vercel.app)
[ "$V" = "200" ] && AVISO "hay una copia viva en hypeon-website.vercel.app: duplica el sitio en una URL que nadie vigila y que deriva del código real" \
  || PASA "no hay copia respondiendo en Vercel"

TITULO "11. La puerta de entrada al servidor (SSH)"
# El 22 tiene que estar abierto: es por donde se opera. Lo que NO tiene que estar abierto es la
# autenticación por contraseña. El 19-dic estaba activada y había 51.261 intentos fallidos en seis
# días desde una granja de IPs (bloque 77.239.124.x, ~2.088 cada una). El dato que decidió: en todo
# el log, CERO entradas con contraseña — todo el mundo entra con llave, así que apagarlo no rompía
# nada. ⚠️ Ojo con el orden: /etc/ssh/sshd_config.d/*.conf se incluye en la LÍNEA 12 del fichero
# principal y en sshd gana la PRIMERA aparición, así que 50-cloud-init.conf mandaba sobre todo.
SSHCFG=$(ssh -o ConnectTimeout=10 "$SERVIDOR" 'sshd -T 2>/dev/null' 2>/dev/null)
if [ -z "$SSHCFG" ]; then
  AVISO "no se pudo leer la configuración efectiva de sshd"
else
  echo "$SSHCFG" | grep -qi '^passwordauthentication no' \
    && PASA "SSH no acepta contraseñas (sólo llave)" \
    || FALLA "SSH ACEPTA CONTRASEÑAS y el 22 está abierto al mundo: es un blanco de fuerza bruta"
  echo "$SSHCFG" | grep -qiE '^permitrootlogin (prohibit-password|without-password|no)' \
    && PASA "root no entra con contraseña" \
    || FALLA "PermitRootLogin permite contraseña"
fi
FALLOS=$(ssh -o ConnectTimeout=10 "$SERVIDOR" 'grep -cE "Failed password|Invalid user" /var/log/auth.log 2>/dev/null' 2>/dev/null)
[ "${FALLOS:-0}" -gt 1000 ] 2>/dev/null && AVISO "$FALLOS intentos fallidos de SSH en el log: ruido constante. Con las contraseñas apagadas no pueden entrar, pero fail2ban los callaría" || true

TITULO "12. ¿Está pasando algo ahora mismo?"
# Un pico de leads es la señal barata de un ataque en curso. 61 en dos minutos fue el del 19-dic.
if command -v psql >/dev/null 2>&1 && grep -q '^ANALYZER_SUPABASE_DB_URL=' ~/.env 2>/dev/null; then
  DBU=$(grep '^ANALYZER_SUPABASE_DB_URL=' ~/.env | cut -d= -f2- | tr -d '"')
  H=$(psql "$DBU" -tAc "select count(*) from chat_leads where created_at > now() - interval '1 hour'" 2>/dev/null)
  if [ -z "$H" ]; then AVISO "no se pudo consultar la base"
  elif [ "$H" -gt 10 ] 2>/dev/null; then FALLA "$H leads en la última hora — eso no es tráfico normal"
  else PASA "$H leads en la última hora"; fi
else
  AVISO "sin psql o sin ANALYZER_SUPABASE_DB_URL en ~/.env: no se pudo mirar el volumen de leads"
fi

printf '\n\033[1m%d bien · %d mal · %d por mirar\033[0m\n' "$ok" "$mal" "$avisos"
[ "$mal" -gt 0 ] && exit 1 || exit 0

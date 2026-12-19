/**
 * ⚠️ TIENE QUE SER .cjs, no .js: package.json declara "type": "module", así que un .js se lee como
 * ESM y `module.exports` revienta con "module is not defined". Estaba escrito en el CLAUDE.md de
 * este proyecto desde hacía meses y el fichero seguía siendo .js — o sea que NUNCA pudo arrancar
 * nada, y el proceso de producción se había creado a mano.
 *
 * Se descubrió el 2026-12-19 de la peor manera: al cerrar el puerto 3400 hizo falta recrear el
 * proceso (PM2 guarda los args del arranque, así que un reload no cambia la dirección de escucha),
 * se borró el proceso confiando en este fichero, y el sitio se quedó en 502 porque este fichero no
 * arranca. La lección: no borres un proceso de PM2 sin haber comprobado ANTES que puedes recrearlo.
 *
 * `interpreter` iba apuntando a /root/.nvm/versions/node/v24.0.0/bin/node, que NO EXISTE en el
 * servidor. El bueno es /usr/bin/node (v20.19.3), comprobado el 19-dic: es el que llevaba el
 * ecosystem.config.cjs que vivía SUELTO en el servidor, fuera de git — la razón por la que el
 * proceso no se podía recrear desde el repositorio. Esa copia quedó como .cjs.pre-git.
 *
 * `-H 127.0.0.1` es deliberado y NO se quita: el 19-dic el proceso escuchaba en *:3400 sin
 * cortafuegos, alguien lo encontró y metió 61 leads falsos hablando directo con Next, sin pasar
 * por nginx. nginx hace proxy a http://127.0.0.1:3400.
 */
module.exports = {
  apps: [
    {
      name: 'hypeon-website',
      cwd: '/opt/hypeon-website',
      script: 'node_modules/.bin/next',
      args: 'start -H 127.0.0.1 -p 3400',
      interpreter: '/usr/bin/node',
      env: {
        NODE_ENV: 'production',
        NEXT_TELEMETRY_DISABLED: '1',
      },
      max_memory_restart: '512M',
      exp_backoff_restart_delay: 100,
    },
  ],
};

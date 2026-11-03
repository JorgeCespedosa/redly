# Redly

**Noticias sin ruido.** La gente deja su email en [redly.es](https://redly.es) y
cada mañana a las 8:00 (hora de Madrid) Redly lee 25 periódicos, Claude elige
lo que hay que saber hoy por secciones (España, Internacional, Economía,
Tecnología, Deportes) y se envía a cada suscriptor.

```
redly.es (public/) ─► POST /api/subscribe ─► MongoDB Atlas
                                                    │
8:00 ─► RSS de 25 periódicos ─► Claude ─► Resend ───┴─► email de cada suscriptor
```

## Estructura

| Archivo | Qué hace |
|---|---|
| `server.js` | Servidor web: landing, alta, baja, export CSV, `/healthz`, `/admin/run-daily` y programador de las 8:00 |
| `index.js` | Envíos manuales y pruebas (`npm run send`) |
| `src/feeds.js` | Lista de periódicos (RSS). Añade o quita aquí |
| `src/newsletter.js` | Descarga titulares, Claude elige las noticias, plantilla del email y envío |
| `src/db.js` | Base de datos en MongoDB (suscriptores, envíos, ediciones y visitas) y copia única desde el SQLite antiguo |
| `.github/workflows/envio-diario.yml` | Despierta el servidor alrededor de las 8:00 y lanza el envío (plan gratuito de Render) |
| `public/` | Landing, política de privacidad y marca (`marca/`, `email/`) |
| `render.yaml` | Configuración del despliegue en Render |

## En local

Requiere Node 24.

```bash
npm install
cp .env.example .env   # y rellena las claves
npm start              # http://localhost:3000
```

Comandos útiles:

```bash
npm run send -- --preview preview.html   # genera la newsletter de hoy en un HTML, sin enviar
npm run send -- --to tu@email.com        # envío de prueba a una sola dirección
npm run send                             # envío real a todos los suscriptores (si no se envió hoy)
```

## Despliegue: GitHub → Render → redly.es

### 1. Subir a GitHub

Crea un repositorio **privado** vacío en GitHub (sin README) y:

```bash
git remote add origin https://github.com/TU_USUARIO/redly.git
git push -u origin main
```

`.env` y `data/` están en `.gitignore`: las claves y los suscriptores nunca se suben.

### 2. Crear el servicio en Render

1. En [Render](https://dashboard.render.com): **New → Blueprint** y elige el repositorio.
2. Render lee `render.yaml` y crea el servicio `redly` (plan Starter, Frankfurt)
   con un disco de 1 GB en `/var/data` para la base de datos.
3. Te pedirá las dos claves secretas: `ANTHROPIC_API_KEY` y `RESEND_API_KEY`.
   El resto de variables ya vienen configuradas; `ADMIN_KEY` la genera Render
   (la ves en *Environment*).

Cada `git push` a `main` redespliega automáticamente. Los suscriptores se
mantienen porque viven en MongoDB Atlas, no en el servidor.

### Plan gratuito: el envío de las 8:00

En el plan gratuito, Render duerme el servidor tras 15 minutos sin visitas y el
programador interno no llegaría a las 8:00. Lo despierta el workflow
`.github/workflows/envio-diario.yml`: cada 10 minutos entre las 6:00 y las 9:00
(hora de Madrid, según la época del año) llama a `/admin/run-daily`, que lanza el
envío en cuanto es la hora. El envío solo sale una vez al día. Necesita el secreto
`REDLY_ADMIN_KEY` en GitHub (Settings → Secrets and variables → Actions) con el
mismo valor que `ADMIN_KEY` en Render.

### 3. Conectar redly.es

En Render → servicio `redly` → **Settings → Custom Domains** añade
`redly.es` y `www.redly.es`. Render te mostrará los registros DNS que tienes
que crear en tu proveedor del dominio (normalmente un registro `A` para `redly.es` y un
`CNAME` para `www`). Render emite el certificado HTTPS solo.

### 4. Verificar el dominio en Resend

En [Resend](https://resend.com/domains) añade `redly.es` y crea los registros
DNS que te indique (SPF, DKIM y opcionalmente DMARC). Hasta que no esté
verificado no se puede enviar desde `redaccion@redly.es`.

### 5. Comprobar

- `https://redly.es` carga la landing y `https://redly.es/healthz` devuelve `{"ok":true}`.
- Suscríbete con tu email desde la web.
- Lista de suscriptores: `https://redly.es/admin/subscribers?key=TU_ADMIN_KEY`.
- Prueba de envío sin esperar a las 8: en Render → **Shell**:
  `npm run send -- --to tu@email.com`

## Variables de entorno

| Variable | Para qué |
|---|---|
| `ANTHROPIC_API_KEY` | Claude elige y resume las noticias |
| `RESEND_API_KEY` | Envío de los emails |
| `NEWSLETTER_FROM` | Remitente: `Redly <redaccion@redly.es>` |
| `PUBLIC_URL` | URL de la web (logos del email y enlaces de baja) |
| `SEND_TIME` | Hora de envío, hora de Madrid (`08:00`) |
| `ADMIN_KEY` | Clave para descargar la lista de suscriptores |
| `MONGO_URI` | MongoDB Atlas (base de datos `redly`) |
| `DATA_DIR` | Solo para la copia única desde el SQLite antiguo (disco `/var/data`) |

## Pendiente antes de lanzar

- Completar `public/privacidad.html` con los datos del responsable (RGPD).
- Subir `public/marca/icono/redly-icono-app-1024.png` como foto de perfil de
  `redaccion@redly.es` para que salga el icono en la bandeja de entrada.

# Snowlog (nombre provisional)

Web para esquiadores y snowboarders:

- **Mi temporada:** días esquiados, calendario, estaciones y países visitados.
- **Perfil público o privado**, eligiendo qué partes se ven.
- **Estaciones del mundo** en mapa y lista, con ficha, enlace a la web oficial y reseñas con valoraciones 1–5 estandarizadas.
- **Mi armario**: la ropa y el material de cada usuario por categorías, con foto, y un maniquí para probar conjuntos.

HTML, CSS y JavaScript sin compilación. Supabase para cuentas y datos. Sin configurar nada funciona en **modo demo**, con los datos guardados en el navegador.

## Probarla en tu ordenador

Necesita un servidor local, porque usa módulos de JavaScript. Desde la carpeta del proyecto:

```bash
python3 -m http.server 8000
# o bien: npx serve .
```

Abre <http://localhost:8000> y pulsa **Entrar → Probar con la cuenta demo**.

## Estructura

| Carpeta / archivo | Qué hay |
| --- | --- |
| `index.html` | Estructura base de la página |
| `css/styles.css` | Diseño (colores y tipografías al principio) |
| `js/config.js` | Nombre, email, claves de Supabase, edad mínima |
| `js/i18n.js` | Todos los textos en inglés y español |
| `js/ratings.js` | Categorías de valoración (lista cerrada) |
| `js/app.js` | Cabecera, pie y rutas (`#/resorts`, `#/me`…) |
| `js/views/` | Una página por archivo |
| `js/store/` | Datos: `local.js` (demo) y `supabase.js` (real), con las mismas funciones |
| `data/resorts.json` | Estaciones (se regenera con el script) |
| `data/resort-overrides.json` | Correcciones manuales de estaciones (web, nombre) |
| `data/brands.json` | Marcas (autocompletar y web oficial en Mi armario); tiendas, descuentos y afiliados para más adelante |
| `supabase/schema.sql` | Tablas y reglas de privacidad de la base de datos |
| `scripts/import-openskimap.mjs` | Importa todas las estaciones del mundo |
| `manifest.webmanifest`, `sw.js` | Para instalarla en el móvil como app (PWA) |
| `legal.html` | Borrador de textos legales |

## Pasar a cuentas reales (Supabase)

1. Crea una cuenta en [supabase.com](https://supabase.com) y un proyecto **en una región de la UE**.
2. En **SQL Editor**, pega el contenido de `supabase/schema.sql` y pulsa **Run**.
3. En **Project Settings → API**, copia la *Project URL* y la *anon public key* en `js/config.js`.
4. En **Authentication → URL Configuration**, pon la dirección de tu web en *Site URL* (y `http://localhost:8000` para pruebas).
5. Recarga la web: el aviso de modo demo desaparece y el registro es real.

La clave *anon* es pública a propósito. La privacidad la garantizan las reglas RLS de `schema.sql`, no el código de la web. Nunca pongas la clave *service_role* en la web.

## Importar todas las estaciones del mundo

```bash
node scripts/import-openskimap.mjs
```

Genera `data/resorts.json` con las estaciones de esquí alpino de [OpenSkiMap](https://openskimap.org), que son datos de OpenStreetMap con licencia ODbL. Hay que mantener la atribución que aparece en el pie y en la página de estaciones. Las estaciones que ya existían conservan su id, para no romper reseñas ni días. Después, corrige webs o nombres en `data/resort-overrides.json`.

## Mi armario

Cada usuario guarda su ropa y material en categorías (lista cerrada en `js/gear.js`) y viste un maniquí en SVG (`js/views/mannequin.js`) con el color de cada prenda. Para añadir una prenda:

- **Marca y modelo**: el botón «Buscar fotos» abre Google Imágenes y el usuario pega el enlace de la foto. Si la marca está en `data/brands.json`, también sale el enlace a su web.
- **Foto**: se procesa en el navegador (`js/photo.js`). Se reduce de tamaño, se quita el fondo si es liso y se detecta el color de la prenda.

Es privado: solo lo ve su dueño (RLS en `gear_items` y en el bucket de Storage `gear`). Al ejecutar `supabase/schema.sql` se crean la tabla y el bucket.

### Búsqueda automática de fotos (opcional)

Con la búsqueda activada, el botón «Buscar fotos» enseña los resultados dentro del formulario. Al tocar uno, la foto se importa, se le quita el fondo y se detecta el color, igual que con una foto subida. Si la búsqueda no está activada, el botón abre Google Imágenes como antes.

Funciona con la Edge Function `supabase/functions/gear-image-search`, que guarda la clave del proveedor en el servidor (nunca en la web) y aplica un límite diario por usuario: 30 búsquedas y 100 fotos importadas, configurable en `use_gear_search()` de `schema.sql`.

1. Saca una clave de un proveedor de búsqueda de imágenes (revisa precios y condiciones en su web):
   - **Brave Search API** (recomendado, `brave`): plan con búsqueda de imágenes en <https://api-dashboard.search.brave.com>.
   - **Serper** (`serper`): <https://serper.dev>.
   - **Google Custom Search** (`google`): solo si ya tienes acceso. No admite clientes nuevos y Google anunció su cierre.
2. Instala la [CLI de Supabase](https://supabase.com/docs/guides/cli) y vincula el proyecto:
   ```bash
   supabase login
   supabase link --project-ref TU_PROJECT_REF
   ```
3. Guarda los secretos (no van en el repositorio):
   ```bash
   supabase secrets set IMAGE_SEARCH_PROVIDER=brave IMAGE_SEARCH_API_KEY=tu_clave
   ```
   Para Google añade `IMAGE_SEARCH_CX=id_del_buscador`. Para limitar desde qué webs se puede llamar: `ALLOWED_ORIGINS=https://tudominio.com`.
4. Despliega la función:
   ```bash
   supabase functions deploy gear-image-search
   ```
5. Vuelve a ejecutar `supabase/schema.sql`, que crea el contador de uso diario.

En `js/config.js`, `imageSearchFunction` es el nombre de la función. Déjalo vacío para desactivarla. En modo demo no hay búsqueda automática.

Las fotos importadas se guardan como copia privada en el armario del usuario, que es el único que puede verlas.

`data/brands.json` mantiene los campos de descuentos y afiliados (`affiliate: true` siempre que el enlace dé comisión) para usarlos más adelante.

## Publicarla

1. Crea un repositorio en GitHub y sube el código:
   ```bash
   git init && git add . && git commit -m "Primera versión"
   git branch -M main
   git remote add origin https://github.com/TU-USUARIO/snowlog.git
   git push -u origin main
   ```
2. En [Netlify](https://netlify.com) o [Vercel](https://vercel.com): *Add new project → Import from GitHub*, sin comando de build y con carpeta raíz `/`.
3. Cada `git push` publica una versión nueva. Añade tu dominio en la configuración.

GitHub Pages también vale (*Settings → Pages → main / root*).

## Ideas para seguir con Claude Code

- «Añade un resumen de temporada para compartir en Instagram.»
- «Añade insignias: 10, 25, 50 y 100 días, y 5 países.»
- «Añade seguir a amigos y un ranking de días esta temporada.»
- «Añade una lista de estaciones que quiero visitar.»
- «Prepara la app con Capacitor para Android e iOS.»

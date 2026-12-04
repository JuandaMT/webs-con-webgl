# CRM de clientes (webs WebGL)

Pequeño CRM local para encontrar negocios con Google Maps, llevar el embudo (prospecto → ganado/perdido), notas, historial, recordatorios y ventas.

## Arrancar en local

Necesitas Node 18+ (sin `npm install`, no hay dependencias).

```bash
node crm/server.js
```

Abre http://localhost:5175 (solo accesible desde tu máquina). Otro puerto: `PORT=6000 node crm/server.js`.

## Clave de Google Maps (opcional, para «Buscar»)

1. Copia `crm/config.example.js` a `crm/config.local.js` y pon tu clave.
2. En Google Cloud habilita **Maps JavaScript API** y **Places API (New)**, y restringe la clave a `localhost`.
3. Reinicia el servidor.

Sin clave, todo funciona salvo el buscador (puedes añadir clientes a mano).

## Contactar y seguimiento

- **Ficha del cliente:** teléfono, email y botones **Llamar**, **WhatsApp** y **Email**. El WhatsApp usa el prefijo de país `phonePrefix` (por defecto `34`) cuando el teléfono no trae `+` ni `00`; en Netlify es la variable `CRM_PHONE_PREFIX`.
- **Mensajes:** en la ficha eliges una plantilla y se rellena con los datos del cliente (`{nombre}`, `{tipo}`, `{saludo}`, `{tu_nombre}`, `{web_actual}`, `{web_propuesta}`, `{precio}`). Lo que falte sale como `[campo]` para completarlo antes de enviar. Al abrir WhatsApp o el correo se anota en el historial y un prospecto pasa a «Contactado». Las plantillas y tu nombre se editan en **Ajustes → Mensajes** y se guardan con tus datos.
- **Avisos:** un contador rojo en «Panel» con las acciones vencidas y las de hoy, y un aviso al abrir el CRM (se silencia con «Ver» o ✕ hasta mañana).
- **Tablero en el móvil:** mantén pulsada una tarjeta (~0,35 s) y arrástrala a otra columna; cerca de los bordes el tablero se desplaza solo. Con el ratón se arrastra como siempre.
- **Conversión por tipo de negocio** (en el Panel): por cada tipo, clientes, contactados, ganados, perdidos, conversión (ganados ÷ cerrados) e ingresos. Agrupa sin distinguir mayúsculas ni acentos, avisa con `*` cuando hay menos de 5 cierres y al pulsar un tipo te lleva a sus clientes.
- **Origen de cada cliente:** al guardar desde Buscar se apunta la búsqueda de la que salió («joyería en Madrid», «joyería · zona del mapa»); los que creas a mano son «Manual». Se edita en la ficha, y en el Panel puedes alternar la conversión **Por tipo / Por origen** para ver qué búsquedas rinden más.
- **Evolución mensual** (en el Panel): conversión de cada mes y acumulada (líneas, una sola escala) y cierres ganados/perdidos por mes (barras), hasta los últimos 12 meses. Pasa el ratón o el foco del teclado por un mes para ver el detalle, o pulsa «Tabla» para verlo como tabla. Un cierre cuenta en el mes en que marcaste el cliente como Ganado o Perdido (se guarda `closedAt`); los cierres antiguos usan la fecha del historial o, si no la hay, la de la última modificación, y se avisa. Los puntos huecos son meses con menos de 3 cierres.
- **Lista de clientes:** ordena pulsando las cabeceras, filtra por situación (acción vencida, sin próxima acción, sin web propia) y exporta lo que ves a CSV (abre bien en Excel en español).

## Versión en Railway (equipo, usuarios y roles)
Es la misma aplicación que en Netlify (mismos usuarios, roles y registro de actividad), pero como servidor Node permanente (`railway.mjs`) con los datos en un **volumen** en lugar de Netlify Blobs.

1. En Railway: **New Project → Deploy from GitHub repo** y elige este repositorio y la rama que quieras publicar.
2. En el servicio, **Settings → Root Directory: `crm`**. Railway ejecuta `npm start` (= `node railway.mjs`) y comprueba `/healthz`.
3. **Add Volume** (clic derecho en el lienzo o `Ctrl/Cmd+K`) y móntalo en `/data`.
4. **Variables**:
   - `CRM_DATA_DIR` = `/data` (obligatoria: sin ella los datos se perderían en cada despliegue)
   - `CRM_PASSWORD` = contraseña de la cuenta de emergencia `admin`
   - `CRM_SECRET` = 32+ caracteres aleatorios (`openssl rand -hex 32`)
   - opcionales: `GOOGLE_MAPS_KEY`, `CRM_REGION`, `CRM_CURRENCY`, `CRM_CENTER`, `CRM_PHONE_PREFIX`…
5. **Settings → Networking → Generate Domain**, entra con `admin` y crea al equipo desde Ajustes.

Límites: usa **una sola réplica** (el volumen solo se monta en una y las escrituras simultáneas se coordinan en memoria). Las copias diarias que hace el CRM están en el mismo volumen, así que activa también las copias de seguridad del volumen en Railway o exporta el CSV de vez en cuando.

## Hoy: qué toca trabajar
La pestaña **Hoy** (☀) ordena el día por prioridad: cobros pendientes, acciones vencidas, acciones para hoy, renovaciones próximas, seguimientos sin fecha (contactado 4 días, reunión 2, propuesta 3), mantenimiento por ofrecer y contactos nuevos hasta cumplir el **objetivo diario** (10 por defecto; se cambia con − / + y se guarda en el navegador).
Cada tarea tiene botones para contactar (llamar, WhatsApp, correo) y para anotar el resultado en un clic (sí / nada / luego / no), o aplazar 1, 3 o 7 días. El número rojo del menú cuenta lo urgente (vencido, de hoy, cobros vencidos, renovaciones en 14 días).

## Potencial, tipo de teléfono y «No contactar»
- **Potencial (0–100)**: suma puntos por no tener web (40) o solo redes (30), buena valoración, muchas reseñas y canal de contacto (móvil 20, fijo 12). Caliente ≥ 70, templado ≥ 45, frío. Se puede ordenar y filtrar por él; los pesos son fijos.
- **Móvil o fijo**: solo se reconocen números de España (+34) y Colombia (+57); en otros países no se indica. Sirve para decidir si escribir por WhatsApp.
- **No contactar**: casilla en la ficha. Pide confirmación antes de llamar o escribir a ese cliente y no entra en las colas de Hoy.

## Proyectos y mantenimiento
Al marcar un cliente como **Ganado** se crea su proyecto: etapa (briefing, diseño, revisión, publicada), lista de lo que falta por parte del cliente y cobros (señal, resto…) con fecha. La vista **Clientes → Proyectos** es un tablero por etapas, y el Panel resume cobros pendientes.
Tras publicar, la ficha ofrece el **plan de mantenimiento**: cuota mensual y renovaciones de dominio y hosting. El Panel calcula los ingresos recurrentes mensuales y Hoy avisa de renovaciones próximas y de webs publicadas hace ≥ 3 días sin plan (puedes marcarlo como rechazado).

## Ruta de visitas
En **Hoy → Ruta de visitas** eliges comercios con ubicación (los añadidos desde «Buscar»), o pulsas «Elegir los mejores cerca» (radio 25 km) y se calcula el mejor orden. Con ≤ 8 paradas el orden es óptimo; con más es una aproximación. Puedes partir de tu ubicación y abrir la ruta en Google Maps (máx. 9 paradas). Anota el resultado de cada visita en el momento.
Límites: los tiempos son estimaciones (a pie 4,5 km/h, en coche 22 km/h con trazado ×1,3), los clientes creados a mano no tienen ubicación y no aparecen, y el mapa dentro de la app solo se ve con clave de Google Maps. En el artefacto no hay mapa ni geolocalización.

## Compartirlo como artefacto de claude.ai

Para pasarle el CRM a alguien sin que instale nada: `python3 crm/artifact/build.py` genera **una sola página** (`crm/artifact/dist/crm-artefacto.html`) a partir de `public/` y se publica con la herramienta Artifact. Para actualizarlo, vuelve a generarla y publica el mismo archivo.

- Cada persona tiene sus **datos privados** (un documento por cliente en su espacio de la base de datos del artefacto; ni siquiera los ve quien lo publicó). Sin sesión de Claude, o sin permiso para guardar, se guardan solo en ese navegador y se avisa.
- Para que alguien guarde en su cuenta hay que compartirle el artefacto con nivel **Colaborador** o superior; con Lector o Comentarista, se queda en el navegador.
- Trae un botón para **cargar clientes de ejemplo** y otro para borrarlos, y Ajustes permite elegir moneda y prefijo del país.
- No funciona en el artefacto: el buscador de Google Maps (no se puede cargar allí), los usuarios y roles (cada persona ya tiene lo suyo aparte) y los enlaces `tel:`/`mailto:` (se copia el dato por si no se abren). Las descargas pasan por la capacidad de descargas y los avisos de «¿seguro?» por un cuadro propio.
- `crm/artifact/pre.js` y `post.js` son la capa que adapta el CRM; `app.js` no se duplica ni se modifica.

## Datos y privacidad

- Los clientes se guardan en `crm/data/crm.json` (más una copia `.bak` del guardado anterior).
- `crm/data/` y `crm/config.local.js` están en `.gitignore`: **nunca se suben al repo**.
- Aun así, como GitHub Pages publica el repo, el código del CRM es público (sin datos ni claves). Si no quieres eso, no lo hagas commit.
- Ajustes → Exportar/Importar JSON para copias de seguridad.

## Versión en Netlify (equipo, usuarios y roles)

La misma web puede vivir en Netlify para trabajar en equipo: la API es una función (`netlify/functions/api.mjs`), los datos se guardan en **Netlify Blobs** y cada persona entra con su **usuario y contraseña**, con un **rol** que decide qué puede ver y hacer. El modo local (`node crm/server.js`) sigue siendo de una sola persona y sin usuarios, como siempre.

### Desplegar

Desde la carpeta `crm/` (necesitas `npm i -g netlify-cli` y `netlify login`). Requiere **Node 22** (ya fijado en `netlify.toml`; si el despliegue se queja de la versión, pon `NODE_VERSION=22` en las variables del sitio).

```bash
npm install
netlify sites:create --name mi-crm        # solo la primera vez; apunta el ID del sitio
```

Variables de entorno (ponlas **antes** de desplegar):

```bash
netlify env:set CRM_PASSWORD "una-contraseña-larga-y-única" --site <ID_DEL_SITIO>
netlify env:set CRM_SECRET "$(openssl rand -base64 48)" --site <ID_DEL_SITIO>
netlify env:set GOOGLE_MAPS_KEY "tu-clave" --site <ID_DEL_SITIO>      # opcional (buscador)
```

- `CRM_PASSWORD`: contraseña de la cuenta de emergencia **`admin`** (obligatoria).
- `CRM_SECRET`: clave con la que se firman las sesiones, **mínimo 32 caracteres aleatorios** (obligatoria; sin ella la API se niega a funcionar). No la cambies si no hace falta: invalida las sesiones de todos.
- Opcionales: `CRM_CURRENCY` (por defecto `EUR`), `CRM_PHONE_PREFIX` (WhatsApp, por defecto `34`), `CRM_REGION` (`es`, `co`…), `CRM_LANGUAGE`, `CRM_CENTER` (`lat,lng` del mapa), `CRM_ZOOM`, `CRM_MAP_ID`.

```bash
netlify deploy --prod --dir public --functions netlify/functions --site <ID_DEL_SITIO>
```

### Primer acceso y creación del equipo

1. Entra con usuario **`admin`** y la contraseña `CRM_PASSWORD`. Es una cuenta de emergencia: su contraseña vive en Netlify, no en la base de datos, y no se puede desactivar ni cambiar desde la web.
2. En **Ajustes → Equipo** crea a cada persona (nombre, usuario y rol). Se genera una **contraseña temporal** que se muestra una sola vez: pásasela por un canal privado.
3. La persona entra, y la web le obliga a elegir su propia contraseña (mínimo 10 caracteres) antes de ver nada.
4. Conviene crear tu propio usuario con rol **Admin** y usar la cuenta `admin` solo como recuperación.

### Roles y permisos

Los permisos de cada rol están fijados en el servidor (`netlify/lib/rbac.mjs`) y se ven en **Ajustes → Roles y permisos**.

| Permiso | Admin | Comercial | Solo lectura |
|---|:-:|:-:|:-:|
| Ver todos los clientes (sin esto, solo los suyos) | ✓ | | ✓ |
| Crear clientes | ✓ | ✓ | |
| Editar / eliminar sus clientes | ✓ | ✓ | |
| Editar / eliminar cualquier cliente | ✓ | | |
| Asignar o cambiar el responsable | ✓ | | |
| Exportar clientes | ✓ | ✓ | |
| Importar datos (reemplaza todo) | ✓ | | |
| Usar el buscador de Google Maps | ✓ | ✓ | |
| Editar las plantillas de mensaje | ✓ | | |
| Gestionar usuarios | ✓ | | |
| Ver el registro de actividad | ✓ | | |

- Cada cliente tiene un **responsable**. Quien crea un cliente (a mano o desde Buscar) queda como responsable; solo un admin puede reasignarlo. Un comercial solo ve los clientes de los que es responsable.
- Los clientes anteriores a los usuarios no tienen responsable: solo los ven Admin y Solo lectura, y un admin puede asignárselos a alguien.
- Los admin y Solo lectura tienen en el Panel la conversión **por responsable**, y en Clientes un filtro por responsable.
- Para añadir o cambiar un permiso, edita `rbac.mjs`: es la única definición, la web la lee del servidor.

### Cómo se protege

- **Los permisos los aplica el servidor en cada operación**, no la web: ocultar un botón es solo comodidad. Aunque alguien llame a la API a mano, no puede ver, editar, borrar, asignar ni importar lo que su rol no permite.
- Contraseñas guardadas con *scrypt* (nunca en claro). Las sesiones son tokens firmados que duran 14 días; **cambiar el rol, desactivar, restablecer la contraseña o eliminar a alguien cierra sus sesiones al instante**.
- 10 intentos fallidos seguidos bloquean el acceso 15 minutos, por IP y por usuario. Los mensajes de error no revelan si un usuario existe.
- Se guarda **cliente a cliente**, con un número de versión por registro: si dos personas editan el mismo cliente a la vez, la segunda recibe un aviso y ve la versión de la primera en vez de pisarla. Editar clientes distintos a la vez no genera conflictos. Los datos de los demás se refrescan solos cada 45 s.
- Cada dato que llega se valida en el servidor (campos permitidos, tipos, longitudes).
- **Registro de actividad** (Ajustes → Registro de actividad, solo admin): quién hizo qué y cuándo. Anota accesos (con el usuario y la IP, también los fallidos y los bloqueos), cambios de cuenta, altas, cambios de rol, desactivaciones, restablecimientos y bajas de usuarios, cada alta, edición, reasignación y borrado de clientes, importaciones, cambios de plantillas y los **intentos no permitidos** (alguien que se salta la interfaz). De las ediciones solo se guarda *qué campos* cambiaron; **nunca** contraseñas ni el contenido de las notas. Se guarda un documento por día en Blobs, solo se puede añadir (la web no ofrece borrarlo ni editarlo), se conserva 90 días y tiene un tope de 5.000 eventos al día. Si el registro fallara, la operación sigue y el error queda en el log de la función. Como incluye direcciones IP, avisa de ello a quien use el CRM.
- Copia de seguridad automática **una por día** (estado anterior a la primera escritura del día), conservadas 30 días, en Blobs (`backup-AAAA-MM-DD`).
- La web no se indexa (`noindex`) y no admite iframes.

### Después de desplegar

- **Clave de Maps:** en Google Cloud restríngela al dominio `https://mi-crm.netlify.app/*` (la clave llega al navegador, como en cualquier mapa web).
- **Pasar tus datos de local a la nube:** en local, Ajustes → Exportar JSON; en la web de Netlify, entra como admin y Ajustes → Importar JSON. Luego asigna los clientes a cada responsable.
- **Si ya tenías la versión anterior desplegada** (una sola contraseña): tus clientes se conservan; todas las sesiones caducan y tendrás que entrar como `admin` con `CRM_PASSWORD`. Falta definir `CRM_SECRET`.
- **Probar en local con Netlify:** crea `crm/.env` con `CRM_PASSWORD=...` y `CRM_SECRET=...` (está en `.gitignore`) y ejecuta `netlify dev --cwd crm --port 5177`.

### Límites que conviene conocer

- Las sesiones se guardan en el navegador (`localStorage`): quien tenga acceso a ese navegador está dentro hasta que cierre sesión o caduque. Cierra sesión en equipos compartidos.
- No hay recuperación de contraseña por correo: si alguien olvida la suya, un admin la restablece desde Equipo.
- El registro no es a prueba de quien administre el propio sitio de Netlify: esa persona podría tocar los datos fuera de la web. Protege el acceso a Netlify igual que a la contraseña de `admin`.
- Las pruebas del control de escrituras simultáneas se hicieron contra el emulador local de Blobs; en producción se apoyan en que Netlify garantiza la atomicidad de las escrituras condicionales.

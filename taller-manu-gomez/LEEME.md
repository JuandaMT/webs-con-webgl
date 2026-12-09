# Talleres Manu Gómez · tour WebGL (demo)

Tour por el taller con 10 imágenes generadas con Gemini. WebGL puro, sin dependencias ni build.

    cd taller-manu-gomez && python3 servir.py     # abre http://localhost:5180 (Windows: py servir.py)

**No se abre con doble clic en `index.html`** (`file://`): el navegador bloquea las texturas WebGL de archivos locales (`SecurityError`). Hace falta siempre un servidor, local o de hosting.

- **Efecto:** al hacer scroll la cámara "avanza" hacia el punto de fuga y se funde con la siguiente escena. Cada píxel se mueve según su profundidad (`depth/*.webp`, blanco = cerca), así que lo cercano pasa más rápido que lo lejano. El ratón y un balanceo suave mueven la cámara en lateral con paralaje real. Todas las imágenes llevan el punto de fuga centrado.
- **Mapas de profundidad:** `python3 -I tools/make_depth.py <modelo.onnx>` los regenera con Depth Anything V2 small (la URL del modelo está en el script). Si cambias una imagen, vuelve a lanzarlo.
- **Puntos interactivos:** objeto `HS` en `index.html` (3 por escena, textos de ejemplo). Cada uno lleva `x,y` como fracción de la imagen (y desde arriba); la profundidad la lee del mapa y siguen el mismo paralaje que la escena. Aparecen cuando la escena está en reposo; pasa el ratón, toca o usa el teclado (Tab) para abrir la tarjeta, Esc para cerrar.
- **Formulario de cita:** aparece en la última escena (también con el botón "Pedir cita" de la cabecera). Valida en el navegador, no admite domingos ni sábados por la tarde y lleva un campo trampa anti-bots. **No envía nada** mientras `FORM_ENDPOINT` (en `index.html`) esté vacío: enseña la confirmación con el aviso de demo. Para recibir las citas, pon ahí la URL que acepte un POST JSON (Formspree, Netlify Forms, tu API).
- **Azul de marca:** las fotos tienen acentos naranja; el shader los vira a azul (`brand()` en el fragment shader). `?original` en la URL muestra el naranja original.
- **Textos y servicios:** array `SCENES` en `index.html` (son inventados, de ejemplo). Colores: `--blue` y `BLUE`.
- **Imágenes:** los JPG de Gemini están en `originales/` (no se sirven). La web usa `img/*.webp` y `depth/*.webp` (1,4 MB en total frente a ~5 MB). Para cambiar una escena: sustituye el JPG en `originales/` y lanza `python3 -I tools/make_webp.py` y `python3 -I tools/make_depth.py <modelo.onnx>`. El orden alfabético de los nombres es el orden del recorrido y debe coincidir con `SCENES` en `index.html`.
- **Pantalla de carga:** precarga las 20 imágenes con progreso real, espera a las fuentes y bloquea el scroll hasta que todo está en la GPU. Si falla una descarga o no hay WebGL, muestra un mensaje con botón de reintentar.
- Marcada `noindex` por ser demo.

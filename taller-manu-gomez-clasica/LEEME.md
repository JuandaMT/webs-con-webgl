# Talleres Manu Gómez · web clásica (demo)

Versión convencional de la web del taller: HTML, CSS y un poco de JS. Sin WebGL, sin librerías, sin compilar.
Se abre con doble clic en `index.html` o con un servidor:

    cd taller-manu-gomez-clasica && python3 servir.py     # http://localhost:5180

## Qué hay
- **Portada** con foto de la fachada, llamada a la acción y cuatro datos clave.
- **Servicios** (6), **precios orientativos**, **cómo trabajamos**, **el taller**, **preguntas frecuentes**, **contacto con horario** y **formulario de cita**.
- En la barra superior, el estado "Abierto ahora / Cerrado · abre…" se calcula con el horario (`HORARIO` en `js/main.js`) y el día de hoy se resalta en la tabla de horario.
- En móvil: menú desplegable y barra fija abajo con "Llamar" y "Pedir cita".

## Personalizar
- **Textos, precios y datos de contacto:** `index.html`. Todo lo marcado como ejemplo (dirección, teléfono `600 000 000`, email, precios, metros, plantilla) hay que sustituirlo por lo real.
- **Horario:** tabla en `index.html` **y** `HORARIO` en `js/main.js` (también lo usan las validaciones del formulario: domingos cerrado, sábados solo por la mañana).
- **Colores:** variables al inicio de `css/style.css` (`--blue` es el azul de marca).
- **Formulario:** no envía nada mientras `FORM_ENDPOINT` (en `js/main.js`) esté vacío. Pon ahí una URL que acepte un POST JSON (Formspree, Netlify Forms, tu API).
- **Imágenes:** salen de `../taller-manu-gomez/originales/`. `python3 -I tools/recolor.py` cambia los acentos naranja de las fotos al azul de marca y genera `img/<nombre>-800.webp` y `-1600.webp`.

## Antes de publicar
- [ ] Datos reales (nombre legal, dirección, teléfono, WhatsApp, email, horario, precios)
- [ ] Enlaces de aviso legal, privacidad y cookies
- [ ] `FORM_ENDPOINT` configurado
- [ ] Quitar `<meta name="robots" content="noindex, nofollow">`
- [ ] Quitar la nota de "Web de demostración" del pie

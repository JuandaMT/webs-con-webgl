# Junji Ito · Espiral

Web mobile-first en WebGL2 sobre la vida y obra de Junji Ito. Proyecto de fans; todos los dibujos son procedurales (shaders), no reproducen páginas del autor.

## Ejecutar
Sin build ni dependencias; solo necesita servirse por HTTP (módulos ES):

```bash
cd junji-ito && python3 -m http.server 8000
```
Abrir http://localhost:8000.

## Estructura
- `index.html`: contenido (textos de `docs/junji-ito-contenido.md`) y estructura de capítulos.
- `style.css`: paneles tipo viñeta, barra, carrusel, fallback sin WebGL.
- `shader.js`: un fragment shader con una escena por capítulo (espiral, tinta, hatching, ojos, obras, trazo del usuario).
- `main.js`: scroll -> capítulo continuo, entrada de puntero/giroscopio, carrusel, lienzo de dibujo, calidad adaptativa.

## Accesibilidad y rendimiento
Aviso de fotosensibilidad al entrar, botón «Calma» y `prefers-reduced-motion`, resolución adaptativa, pausa con pestaña oculta, fallback estático sin WebGL, giroscopio opcional (permiso de iOS por gesto).

## Imágenes de las obras (ComfyUI u otras)
Pon un archivo cuadrado (o que se recorta a cuadrado) por obra en `img/` con estos nombres exactos; admite `.png`, `.jpg` o `.webp`:

| Archivo | Obra |
|---|---|
| `work-0` | Tomie |
| `work-1` | Uzumaki |
| `work-2` | Gyo |
| `work-3` | Soichi |
| `work-4` | Remina |
| `work-5` | Fragmentos de horror |

Recomendado: 1024×1024, blanco y negro de alto contraste (la web lo convierte a rayas y tonos) y, si quieres, acentos en rojo `#B3121B`, que se conservan en rojo. Si falta alguna, esa obra usa su escena procedural. Los `work-*.png` actuales son marcadores propios, no obras del autor. Efectos: lejos del dedo la imagen se ve a rayas, cerca en tonos reales y se retuerce hacia el toque.

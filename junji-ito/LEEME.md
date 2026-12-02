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

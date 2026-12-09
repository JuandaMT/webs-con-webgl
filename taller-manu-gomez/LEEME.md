# Talleres Manu Gómez · tour WebGL (demo)

Tour por el taller con 10 imágenes generadas con Gemini. WebGL puro, sin dependencias ni build.

    python3 -m http.server 5180 --directory taller-manu-gomez

- **Efecto:** al hacer scroll la cámara "avanza" hacia el punto de fuga (zoom + desenfoque radial en un shader) y se funde con la siguiente escena. Por eso todas las imágenes llevan el punto de fuga centrado.
- **Azul de marca:** las fotos tienen acentos naranja; el shader los vira a azul (`brand()` en el fragment shader). `?original` en la URL muestra el naranja original.
- **Textos y servicios:** array `SCENES` en `index.html` (son inventados, de ejemplo). Colores: `--blue` y `BLUE`.
- **Imágenes:** `img/`, orden = orden del recorrido.
- Marcada `noindex` por ser demo.

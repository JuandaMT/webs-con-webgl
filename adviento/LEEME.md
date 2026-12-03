# Calendario de adviento

Armario 3D (three.js) con 24 puertitas, nieve y guirnalda. Cada día se abre en su fecha (1–24 de diciembre; los días pasados se pueden abrir).

## Ver en local
```
python3 -m http.server 5178 --directory adviento
```
Abrir http://localhost:5178

## Personalizar
Todo lo personal está en `content.js` (nombre, firma, bienvenida y los 24 días). Tipos: `mensaje`, `foto`, `vale`, `cancion`, `pista`, `quiz`, `final`. Las fotos van en `fotos/` (02.jpg, 09.jpg, 16.jpg… o las rutas que pongas).

## Probar
- `?prueba` → todos los días abiertos y no se guarda nada.
- `?dia=10` → simula que hoy es el 10.
- Pulsar 5 veces seguidas el título alterna modo prueba/real en pantalla.
Lo abierto y los vales canjeados se guardan en el navegador de cada móvil (localStorage).

## Publicar
Netlify, carpeta `adviento` (sin build). `_headers` evita que lo indexen.

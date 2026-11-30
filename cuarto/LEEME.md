# Mi cuarto

Diseñador del dormitorio: plano 2D editable (cama, armario, mesilla…), vista 3D y vista «desde la cama» con la pantalla de proyección en la pared del baño.

## Ver en local
```
python3 -m http.server 5177 --directory cuarto
```
Abrir http://localhost:5177

## Qué hace
- Arrastra muebles, la pantalla (línea azul) y el proyector en el plano; ajusta medidas en cm en el panel. `R` gira, `Supr` borra, flechas mueven (Mayús = 10 cm), `Ctrl+Z` deshace.
- Cotas en vivo entre muebles y paredes; avisa si hay choques, si se tapa la entrada o si un paso queda por debajo de 60 cm.
- Proyector: calcula el tamaño de imagen con la relación de proyección, si cabe en la pantalla, si algo interrumpe el haz y el ángulo de visión desde la cama (ideal 30–45°).
- Propuestas A (croquis actual) y B (con mesilla y pantalla centrada). El diseño se guarda en el navegador (localStorage).

## Medidas del croquis (a confirmar)
Habitación estimada 300 × 300 cm; cama 200 × 155 con cabecero en la pared derecha; armario 214 × 60 junto a la entrada; hueco de puerta ≈ 75 cm; techo 250 cm (suposición).

## Estructura
`index.html`, `style.css`, `app.js` (estado, plano Canvas 2D, escena three.js). `vendor/three` es three r160.

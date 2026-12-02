# Mi cuarto

Diseñador del dormitorio: plano 2D editable (cama, armario, mesilla…), vista 3D, vista «desde la cama» y vista realista (tonos ACES, reflejos de entorno, sol por la ventana, lámpara y LED encendidos, tres puntos de vista a la altura de los ojos) con la pantalla de proyección en la pared del baño.

## Ver en local
```
python3 -m http.server 5177 --directory cuarto
```
Abrir http://localhost:5177

## Qué hace
- Arrastra muebles, la pantalla (línea azul) y el proyector en el plano; ajusta medidas en cm en el panel. `R` gira, `Supr` borra, flechas mueven (Mayús = 10 cm), `Ctrl+Z` deshace.
- Cotas en vivo entre muebles y paredes; avisa si hay choques, si se tapa la entrada o si un paso queda por debajo de 60 cm.
- Proyector: calcula el tamaño de imagen con la relación de proyección, si cabe en la pantalla, si algo interrumpe el haz y el ángulo de visión desde la cama (ideal 30–45°).
- Siete propuestas en el desplegable «Propuesta» (A–C con la cama como en el croquis, D–G con la cama girada, H–I con el armario de tu dibujo y J con la ropa en L y tus piezas, K con la cómoda y el espejo junto a la cama, L con el perchero sobre la cómoda y el espejo con balda, M por zonas (noche, vestir, salida y ocio) , N, la M con zapatero, y O, la N con el espejo junto a la puerta (cómoda de 4 cajones, barra larga y espejo redondo de 100 cm; el proyector se apoya en una balda larga del cabecero; mesita flotante con papelera debajo junto a la cama); D con perchero de pared y G con perchero de tubo y espejo enfrente), con armario abierto (barra negra + baldas + cómoda), espejo y alfombra. La pantalla de proyección es fija. Ventana de 1 m configurable (pared de arriba o de la derecha) y aviso si algo la tapa. Con la propuesta O aparece arriba del panel la lista de la compra (medidas, dónde comprar y precio visto), con casillas para marcar lo comprado. El diseño y las casillas se guardan en el navegador (localStorage).

## Medidas del croquis
Escritas en el croquis: 214 cm (tramo de pared de arriba y armario), cama 200 × 155 cm, armario 214 × 60 cm, 3 m de fondo.
Deducidas del dibujo: ancho total 292 cm (hueco de puerta 68 + muro 10 + 214); pilar de 33 × 10 cm en la pared de arriba; pasillo que sigue hacia arriba; puerta del baño de 70 cm en la pared de la pantalla (y 157–227 cm); pantalla de 216 cm (y 43–259 cm).
Suposiciones: techo 250 cm, posición y altura del proyector.

## Estructura
`index.html`, `style.css`, `app.js` (estado, plano Canvas 2D, escena three.js). `vendor/three` es three r160.

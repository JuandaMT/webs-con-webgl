# Talleres Manu Gómez, versión Hallmark

Tercera versión de la demo, hecha con la skill de diseño [Hallmark](https://github.com/nutlope/hallmark) (v2.0.0).
HTML, CSS y JS sin dependencias, igual que la versión clásica, pero con otro diseño y otra estructura.

## Abrirla

```
python3 servir.py
```

Se abre en http://localhost:5180. Con doble clic en `index.html` también funciona.

## Decisiones de Hallmark

- **Tema:** Ink (papel blanco, tinta negra sin tono, Epilogue, filetes finos). El verde azulado del tema se cambia por el azul de la marca, que solo marca estado: abierto, sin cita.
- **Estructura:** Feature Stack. La portada es la propia cita (los próximos días abiertos, sacados del horario) y hay un panel fijo con las zonas del taller.
- **Cierre:** horario de los próximos 7 días, dirección y formulario de cita.
- El sello con todas las decisiones está en la primera línea de `css/style.css`, y el registro en `.hallmark/log.json`.

## Qué editar

- **Horario y festivos:** `HORARIO` y `FESTIVOS` al principio de `js/main.js`. Los días de cita, el estado de la cabecera y la tabla de horario salen de ahí.
- **Formulario:** pon la URL que reciba el POST (Formspree, Netlify Forms, tu API…) en `data-endpoint` del `<form id="cita">`. Mientras esté vacío, el formulario no finge un envío: dice que no se ha enviado.
- **Dirección:** el hueco con borde discontinuo en «Horario y dirección».
- **Precios y servicios:** la lista `#list` de `index.html`. `data-k` lleva las palabras que encuentra el buscador.
- **Fotos:** en `img/` (las mismas que la versión clásica, recoloreadas a azul).

## Comprobación

`node <hallmark>/scripts/sloplint.mjs index.html --render` → 0 FAIL. La regla 22 (grises sin croma) queda anulada a propósito en el sello.

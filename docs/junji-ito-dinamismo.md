# Junji Ito · Diseño del dinamismo WebGL (fase 3)

## 1. Principios
- **Un solo lienzo WebGL a pantalla completa** detrás del texto (DOM). Un único fragment shader con una "escena" por capítulo, mezcladas por scroll. Es lo más barato en móvil.
- **El scroll manda**: una variable `uProgress` (0→1) y `uChapter` (0..6) controlan todo. El texto se queda en HTML (accesible, seleccionable, SEO).
- **Todo procedural**: nada de reproducir páginas de Ito. Ruido, SDFs y patrones de líneas imitan su trazo.
- **El horror se acumula**: cada capítulo añade una deformación más. Al final todo es espiral.

## 2. Paleta y materiales
| Token | Valor | Uso |
|---|---|---|
| `--paper` | #EFE6D2 | Fondo: papel crema con grano |
| `--ink` | #0B0B0C | Tinta, líneas, texto |
| `--accent` | #B3121B (sangre) | Acento único que "infecta" la página |
| `--ghost` | #1A1A1C | Capas de sombra |

Se puede cambiar el acento a verde enfermizo (#6B7F2A) con un solo uniform (`uAccent`). Tipografía: serif editorial de alto contraste para títulos, sans neutra para el texto.

## 3. Técnicas de shader (la "caja de herramientas")
| Técnica | Cómo | Qué evoca |
|---|---|---|
| **Tinta** | fbm + domain warping, umbral duro (`step`) | Manchas y bordes de tinta irregulares |
| **Hatching** | líneas en espacio de pantalla rotadas, grosor modulado por luminancia | Sombreado de rayas cruzadas |
| **Espiral** | coordenadas polares: `a + k·log(r)` o `a + k·r` | *Uzumaki* |
| **Ojos** | rejilla de celdas con SDF de elipse + iris que sigue al dedo | Rostros y miradas, *Tomie* |
| **Glitch de página** | desplazamiento de UV por saltos (`floor(t*k)`) + corte vertical | El "giro de página" del susto |
| **Infección** | máscara radial desde el punto de toque o centro, crece con `uProgress` | El acento rojo que se extiende |
| **Grano de papel** | ruido de alta frecuencia, muy sutil | Textura impresa |

## 4. Escena por capítulo
| # | Capítulo | Escena WebGL | Scroll | Toque | Giroscopio |
|---|---|---|---|---|---|
| 0 | Umbral | Un punto de tinta en papel que gira y se abre en espiral lenta | La espiral se expande al empezar | Tocar acelera la rotación | Inclinar desplaza el centro |
| 1 | Gifu, 1963 | Tinta que se extiende como acuarela sobre papel | Avanza el frente de tinta | Una gota nueva donde tocas | Inclinar "derrama" la tinta |
| 2 | Técnico dental | Aparece hatching sobre formas simples (dientes, perfiles) | Más rayas = más sombra | Pasar el dedo "raya" la zona | Inclinar cambia el ángulo de las rayas |
| 3 | Tomie | Rostro estilizado (SDF) que se duplica en rejilla | La rejilla de caras crece | Los ojos siguen al dedo y se multiplican al tocar | Los ojos siguen la inclinación |
| 4 | Grandes obras | Carrusel; cada tarjeta lanza su mini-escena (tabla del doc de contenido) | Cambio de tarjeta por swipe | Interacción propia por obra | Opcional |
| 5 | Método | Lienzo de dibujo: el dedo traza líneas que se rellenan solas de hatching | Los 4 pasos se activan uno a uno | **Dibujar** | — |
| 6 | Legado | Todo el contenido se pliega en una espiral hasta un punto | Colapso con `uProgress` | Tocar reinicia el ciclo | Inclinar gira la espiral |

Transiciones entre capítulos: `mix` de la escena anterior y la siguiente durante ~0.3 de scroll, con un corte de glitch en el cambio.

## 5. Arquitectura propuesta
- **Stack**: Vite + JavaScript/TypeScript vanilla + **WebGL2 propio** (un quad a pantalla completa y un pequeño helper de uniforms). Sin Three.js: pesa mucho para lo que necesitamos. Si prefieres una librería ligera, **OGL** es la alternativa.
- **Scroll**: scroll nativo + `IntersectionObserver` por capítulo + suavizado (lerp) del progreso en el bucle de render. Sin librerías de scroll pesadas.
- **Archivos**:
  ```
  junji-ito/
    index.html
    src/main.ts         # bucle, estado, uniforms
    src/gl.ts           # contexto, compilación, quad
    src/scroll.ts       # progreso y capítulos
    src/input.ts        # toque, giroscopio
    src/shaders/        # scene.frag, noise.glsl, spiral.glsl, eyes.glsl...
    src/content.ts      # textos (desde docs/junji-ito-contenido.md)
  ```

## 6. Rendimiento y accesibilidad (móvil primero)
- DPR limitado a 1.5–2 y **escala de resolución adaptativa**: si los FPS bajan de ~45, se reduce el render.
- Un solo pase de render, sin buffers intermedios salvo el lienzo de dibujo del capítulo 5.
- Octavas de ruido reducidas en móvil; precisión `mediump` donde se pueda.
- Pausar el bucle con la pestaña oculta y cuando el canvas no esté visible.
- `prefers-reduced-motion`: sin glitch ni giro rápido; escena estática con scroll suave.
- Sin WebGL: fallback con fondo CSS (papel + SVG de espiral estático) y los mismos textos.
- **Giroscopio**: en iOS exige permiso con gesto del usuario. Se pide con un botón discreto ("Activar inclinación") y es opcional.
- Contraste: texto en `--ink` sobre `--paper`; sobre zonas oscuras, texto `--paper`. Objetivo WCAG AA.
- Aviso de fotosensibilidad antes del glitch.

## 7. Plan de implementación (por hitos)
1. **Esqueleto**: Vite, canvas a pantalla completa, scroll por capítulos, textos del doc de contenido.
2. **Capítulos 0 y 6** (espiral): fijan la identidad visual y el uniform principal.
3. **Capítulos 1 y 2** (tinta + hatching).
4. **Capítulo 3** (ojos y rostros).
5. **Capítulo 5** (lienzo de dibujo).
6. **Capítulo 4** (carrusel de obras).
7. Pulido: grano, glitch, rendimiento, accesibilidad, fallback.

## 8. Decisiones abiertas
1. ¿WebGL2 propio (recomendado) u OGL/Three.js?
2. Acento: rojo sangre (recomendado) o verde enfermizo.
3. ¿Activamos giroscopio desde el principio o lo dejamos para el final?
4. ¿Dónde va el proyecto dentro del repo? Propongo una carpeta `junji-ito/` junto a las demás.

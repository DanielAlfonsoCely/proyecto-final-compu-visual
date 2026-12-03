# Cumbre Rush — Documento de diseño

Juego **original** de karts de montaña en 3D para navegador (Three.js).
Carreras de **3 vueltas en circuitos cerrados**: bajadas rápidas, subidas con turbos, saltos, cuevas, pasos estrechos, zonas sin baranda donde te puedes caer, potenciadores y poderes.

> Regla para todos los agentes: todo es original. No uses nombres, personajes, sonidos, mapas ni assets de ningún juego existente. Todo el arte es procedural (geometrías de Three.js) y todo el audio es sintetizado (WebAudio). No hay archivos externos.

## 1. Sensación de juego (lo más importante)
- **Rápido y "pegajoso"**: el kart acelera solo cuesta abajo y el jugador **solo dirige**. La velocidad la ganas con buenas líneas, derrapes, boosts y aterrizajes limpios.
- **Gravedad arcade fuerte**: los saltos se sienten con peso, y los aterrizajes tienen impacto (sacudida de cámara, polvo, sonido).
- **Cámara de persecución** baja y detrás del kart. El FOV sube con la velocidad (70 → 85) y con boost (hasta 92).
- Chocar con una pared no detiene el kart: lo rebota suavemente hacia adentro y quita algo de velocidad.

### Valores objetivo (metros, segundos)
| Parámetro | Valor |
|---|---|
| Velocidad máxima base (plano/pendiente media) | 32 m/s (~115 km/h) |
| Velocidad máxima con boost | ×1.4 |
| Gravedad | 28 m/s² |
| Aceleración base | 0 → 32 m/s en ~3.5 s |
| Pendiente media de pista | 6°–14° hacia abajo |
| Ancho de pista normal / estrecha / cueva | 16 m / 7 m / 11 m |
| Duración de una carrera | 4–5 min: 3 vueltas de 75–95 s (vuelta de 2.6–3.0 km) |
| Subidas para cerrar el circuito | 4.5°–6° (calculadas solas) |
| Corredores por carrera | 6 (jugador + 5 IA) |

### Mecánicas de conducción
- **Giro**: `steer` de -1 a 1. Es más cerrado a baja velocidad y más estable a alta.
- **Derrape** (Espacio mientras se gira): la dirección del derrape queda fijada; mantener el giro hacia ese lado cierra la curva, soltarlo mantiene un derrape medio y el contrario lo abre. Siempre carga mini-turbo. Con 0.7 s de carga sale **azul** (boost de 0.6 s) y con 1.5 s sale **naranja** (boost de 1.1 s). Se suelta para activarlo.
- **Aire**: si no hay suelo debajo, el kart está en el aire. Ahí el giro rota el kart lentamente y la gravedad actúa.
- **Truco aéreo** (↑ / W en el aire, con al menos 0.35 s de aire restante): el kart da una vuelta en barrel roll. Si aterriza completando el truco, recibe un boost de 0.7 s. Si aterriza a mitad del truco, pierde 25 % de velocidad.
- **Aterrizaje**: si cae alineado con el suelo, conserva la velocidad. Si cae muy inclinado (más de 35°), pierde un 15 %.
- **Boost pad** (flechas brillantes en el suelo): boost de 1.0 s.
- **Caídas y rescate**: los tramos con `edge` no tienen pared en ese borde (puentes sin baranda, cornisas, el lado de adentro de algunas curvas; hay balizas rojas). Si el kart se sale y cae 4 m bajo la pista (7 m en el hueco de un salto, o 25 m en cualquier lado), empieza el **rescate en burbuja** (~2.5 s): sigue cayendo 0.55 s con la cámara mirando desde arriba, una burbuja facetada lo atrapa, vuela en arco hasta el último punto seguro, revienta a 2.4 m del suelo y el kart sale a 12 m/s con 1 s de inmunidad (parpadea).

## 2. Inicio: catapulta de lanzamiento
Durante la cuenta regresiva (3-2-1), los karts están amarrados a una catapulta de resorte.
- El jugador **mantiene Espacio** para tensar. Un medidor sube y baja continuamente (ciclo de 1.2 s).
- **Al soltar, el valor queda fijado** y se aplica en el "¡YA!" (se puede volver a tensar antes para reintentar). Si sigue manteniendo en el "¡YA!", hay 0.6 s para soltar.
  - Zona verde (0.80–0.95): **"¡Perfecto!"**, boost de 1.6 s.
  - 0.50–0.80: **"¡Bien!"**, boost de 0.8 s.
  - Debajo de 0.5 o sin tensar: salida normal.
- La IA logra resultados variados al azar.

## 3. Personajes (originales)
6 animales con kart propio. Cada uno tiene un **poder de personaje** que se carga con el tiempo (100 % en 14 s) y con las monedas (+4 % por moneda). Se usa con Q / Z.

| id | Nombre | Animal / colores | Poder | Efecto |
|---|---|---|---|---|
| `tuko` | Tuko | Geco verde lima, kart amarillo | **Lengüetazo Turbo** | Dash fuerte de 1.2 s (×1.6 de velocidad máxima) |
| `mora` | Mora | Topo morado, kart turquesa | **Sismo** | Onda expansiva: los rivales a menos de 18 m giran sin control 1.2 s |
| `chispa` | Chispa | Zorro naranja, kart rojo | **Burbuja** | Escudo de 5 s: inmune a objetos y choques, con boost suave ×1.15 |
| `bruno` | Bruno | Oso café, kart verde bosque | **Embestida** | Durante 4 s empuja a los rivales al chocar y no pierde velocidad contra paredes |
| `nilo` | Nilo | Rana azul, kart naranja | **Superbrinco** | Salto vertical de 9 m con impulso hacia adelante (permite volar sobre huecos) |
| `kiko` | Kiko | Mapache gris, kart morado | **Bomba de humo** | Deja una nube de 10 m detrás durante 4 s; los rivales que la cruzan van ×0.6 por 1.5 s |

Al inicio están desbloqueados Tuko, Mora y Chispa. Bruno, Nilo y Kiko cuestan 600, 900 y 1200 monedas.

## 4. Objetos de las cajas (`?`)
Las cajas flotantes giran en la pista y reaparecen 3 s después de recogerlas. El jugador guarda **1 objeto** y lo usa con E / X.

| id | Nombre | Efecto |
|---|---|---|
| `cohete` | Cohete | Boost de 2 s |
| `bolaNieve` | Bola de nieve | Proyectil que sigue la pista y golpea al primer rival de adelante (lo hace girar 1.0 s) |
| `miel` | Charco de miel | Trampa que se suelta detrás; el kart que la pisa va ×0.5 por 1.2 s |
| `iman` | Imán | Atrae las monedas a 12 m durante 6 s |

Reparto de objetos según la posición: los últimos tienen más probabilidad de recibir `cohete`.

## 5. Pistas (originales)
Las pistas se generan a partir de una **spline central** y una **lista de tramos**. Con `loop: true` son circuitos: los giros suman 360°, los tramos `climb: true` calculan su subida para volver a la altura de la salida y el pequeño error de cierre se reparte a lo largo de la vuelta (`src/track/path.js`). La salida y la meta son la misma línea; la parrilla queda justo antes.

**Vueltas**: cada kart lleva `progress` (vueltas continuas, baja si va en reversa) y `lap`. Una vuelta cuenta al cruzar la línea habiendo recorrido el circuito; la carrera termina con `progress >= laps` (3). El HUD muestra la vuelta, su tiempo y avisa "¡Última vuelta!". Los saltos de los circuitos son compactos (`vMax`/`maxLand` por salto) para no perder demasiada altura.

Cada tramo tiene un tipo:

| Tipo | Descripción |
|---|---|
| `open` | Pista ancha normal, con decoración a los lados |
| `narrow` | Paso estrecho (puente, cornisa). Bordes bajos o vacío a los lados |
| `cave` | Túnel o cueva con techo y paredes, iluminación tenue y luces de colores |
| `jump` | Rampa, después un **hueco** sin suelo (tramo aéreo de 25–60 m) y aterrizaje en bajada |
| `boost` | Tramo con varios boost pads |
| `slalom` | Curvas encadenadas con obstáculos decorativos en el medio |

Cada pista tiene filas de **monedas**, 3–4 filas de **cajas de objeto** y varios **boost pads**.

**Atajos ocultos** (`shortcuts` en cada pista, `src/track/shortcuts.js`): un camino alterno sale por el lado interior de una curva y vuelve a la pista más adelante. La entrada se esconde tras una **cortina** que cuelga de un arco de rocas (ramas escarchadas, lianas o ceniza, según el tema) y se aparta cuando un kart la cruza. Adentro el camino es angosto (4.2 m de semiancho) y corre por una cañada tallada en la ladera; donde pasa sobre el abismo es un **puente sin baranda** con balizas rojas: si te sales, rescate en burbuja desde la entrada. Mientras vas en el atajo el progreso avanza como si recorrieras el tramo que te saltas, así que las posiciones y las vueltas siguen bien. Los bots deciden en cada vuelta si lo toman con probabilidad `ai.shortcutSkill` (la dificultad la ajusta).

| Pista | Atajo | Ahorro |
|---|---|---|
| Pico Escarcha | Grieta escondida: corta por dentro la curva de la cueva, con un turbo | ~90 m + turbo |
| Selva Eco | Sendero de lianas, con un puente colgante y dos turbos | ~80 m + turbos |
| Cañón Brasa | Puente de basalto sobre la lava, con dos turbos | ~60 m + turbos |

| id | Nombre | Tema | Carácter |
|---|---|---|---|
| `pico` | Pico Escarcha | Montaña nevada: pinos, rocas, cristales de hielo, nieve cayendo | 2.65 km: dos saltos, puente de hielo sin baranda, cueva y subida por un valle con turbos |
| `selva` | Selva Eco | Selva: árboles gigantes, lianas, flores, cascadas, ruinas | 3.0 km: óvalo alrededor del templo, dos puentes sin baranda sobre el río, cuevas y slalom |
| `canon` | Cañón Brasa | Cañón volcánico: roca roja, lava, géiseres, cristales | 3.0 km: baja del cráter con dos saltos, cornisas sobre lava y sube en espiral |

Desbloqueo: Pico Escarcha está abierta. Selva Eco se abre al quedar top 3 en Pico, y Cañón Brasa al quedar top 3 en Selva.

## 6. Progresión y economía
- Recompensa por posición: 1º 150, 2º 100, 3º 70, 4º 40, 5º y 6º 20 monedas, más las monedas recogidas en la carrera.
- **Mejoras del kart** (propias de cada personaje), 5 niveles cada una. Costos: 100, 200, 400, 700 y 1100.
  - `engine` (Motor): +4 % de velocidad máxima por nivel.
  - `accel` (Aceleración): +7 % por nivel.
  - `handling` (Manejo): +6 % de giro y agarre en derrape por nivel.
  - `boost` (Turbo): +6 % de potencia y duración de los boosts por nivel.
- La IA escala con la pista (Pico < Selva < Cañón) y se adapta al nivel de mejoras del personaje del jugador.
- Guardado en `localStorage`.

## 7. Controles
| Acción | Teclado | Táctil |
|---|---|---|
| Girar | ← → / A D | Mitad izquierda / derecha de la pantalla |
| Derrapar / tensar catapulta | Espacio / Shift | Botón "Derrapar" |
| Truco aéreo | ↑ / W | Deslizar hacia arriba |
| Usar objeto | E / X | Botón de objeto |
| Poder de personaje | Q / Z | Botón de poder |
| Mirar atrás | C / B (mantener) | Botón "atrás" |
| Pausa | Esc / P | Botón de pausa |

## 8. Pantallas
Título → Selección de personaje → Selección de pista → Carrera (catapulta, carrera, meta) → Resultados (posición, tiempo, monedas) → (Tienda de mejoras disponible desde el título y desde resultados).

## 9. Estilo visual y de audio
- Low-poly colorido con sombreado suave, sombras, niebla atmosférica y cielo degradado. Personajes con estilo cartoon adulto: cada uno es una sola malla esculpida en código (SDF + Surface Nets, `src/art/sdf.js`), con ojos de párpado caído, tatuajes y cicatrices por calcomanía donde tienen sentido.
- Partículas: polvo al derrapar, chispas de mini-turbo (azul/naranja), llamas de boost, polvo de aterrizaje, brillo de monedas, nieve, brasas.
- Audio sintetizado: motor (tono que sube con la velocidad), derrape, boost, moneda, caja, salto, aterrizaje, choque, cuenta regresiva, catapulta y música en bucle por pista (patrón simple con WebAudio).

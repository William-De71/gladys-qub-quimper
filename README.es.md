# Gladys QUB Quimper

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-qub-quimper?sort=semver)](https://github.com/William-De71/gladys-qub-quimper/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-qub-quimper/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-qub-quimper/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![QUB Quimper para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) para **QUB**, los autobuses de Quimper Bretagne Occidentale: las próximas salidas en tus paradas, corregidas en tiempo real, con su retraso y los viajes suprimidos, y el tráfico de tus líneas, con escenas y widgets de panel. Lee los datos abiertos oficiales de QUB (GTFS y GTFS-RT), sin cuenta ni clave.

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Integración comunitaria, sin afiliación ni respaldo de QUB, RATP Dev ni Quimper Bretagne Occidentale.

## Funciones

- **Un dispositivo por parada seguida** (tres en el formulario, hasta 10 más con el botón **Añadir una parada**), escrita por nombre o identificador de andén, y filtrada por **línea** y **dirección**: próxima salida, espera de las dos próximas salidas, retraso de la próxima.
- **Un dispositivo por línea seguida** (hasta seis): su estado de tráfico (normal, aviso de tráfico, alterado, muy alterado) según las alertas de QUB, y los avisos en curso.
- **Tiempo real**: hora estimada y retraso de los viajes que QUB sigue (hasta unas dos horas antes), el horario teórico si no (indicado como tal), los viajes suprimidos y las paradas sin servicio.
- **5 desencadenantes de escena**, **2 acciones de escena** y **2 widgets de panel** (abajo).
- **Una sola petición para todas las paradas seguidas**: el tiempo real de toda la red cada minuto por defecto (30 s a 5 min, cada 10 min de noche cuando no se anuncia nada), las alertas cada 5 minutos, el horario una vez al día y solo si cambió (guardado en `/data`).
- Botones de configuración: probar la conexión, buscar una parada (identificadores de andén, líneas), añadir / quitar / listar paradas, diagnóstico.
- Cuatro idiomas en todas partes: inglés, francés, alemán, español.

## Funcionamiento

![Arquitectura: Gladys habla con el contenedor de la integración, que lee los datos abiertos de QUB por internet (ilustración)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[gladys-qub-quimper container]
  I -->|HTTPS, no key| A[www.data.gouv.fr<br/>GTFS zip]
  I -->|HTTPS, no key| R[feed-qub-quimper.ratpdev.com<br/>notify.ratpdev.com<br/>trip updates, alerts]
  I --- D[(/data<br/>timetable zip, lines, stops, events seen)]
```

Al arrancar, la integración descarga el horario (el zip GTFS, 2 MB, por el enlace estable de data.gouv.fr) y lo guarda en `/data`; los días siguientes lo vuelve a pedir con `If-Modified-Since` y solo descarga una versión nueva. Lee las líneas (`routes.txt`, en el orden de la red: QUB City, A, B, C, 1 a 17, las líneas de domingo D1 a D4, los circuitos escolares P…, los autocares BreizhGo de la estación de autobuses) y reúne los andenes de un mismo nombre en un mismo lugar en una parada (`stops.txt`: «Gare Routière» reúne sus andenes 1 y 7; «Ty Nevez» existe en tres lugares, así que son tres paradas). Luego resuelve lo que escribiste: «city» es la línea QUB City, «resistance» la parada Résistance, «qmpresi0» la parada de ese andén. Del zip extrae las salidas de las paradas seguidas durante ocho días (`stop_times.txt` se descomprime en flujo y se lee línea a línea, sin guardar nunca sus 3 MB en memoria). Con su propio temporizador lee las actualizaciones de viajes de toda la red (una petición sea cual sea el número de paradas) y corrige cada salida de su viaje con la estimación del andén; cada 5 minutos lee las alertas. Cada lectura se compara con la anterior para lanzar los desencadenantes de escena.

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  participant A as Open data of QUB
  I->>A: GTFS zip (once a day, If-Modified-Since)
  I->>G: discovered devices (stops, lines)
  U->>G: creates "QUB Résistance (A → Kerjestin)"
  G->>I: device-created
  loop every minute (real time), 5 minutes (alerts)
    I->>A: trip updates (whole network), alerts
    A-->>I: GTFS-RT feeds
    I->>G: states (next departure, waits, delay, traffic)
    I->>G: scene events (leaving soon, cancelled, disrupted, new message…)
  end
  G->>I: widget-get / scene action
  I-->>G: content from the last reading (read again if older than 90 s)
```

### Transporte

Solo cloud (`"transports": ["cloud"]`): el catálogo muestra la insignia cloud. La integración contacta con `www.data.gouv.fr` / `static.data.gouv.fr` (horario), `feed-qub-quimper.ratpdev.com` (tiempo real) y `notify.ratpdev.com` (alertas). No hay acceso local, así que no hay botón «Preferir la conexión local».

## Dispositivos y funciones

| Dispositivo           | Función                      | Categoría / tipo             | Valores                                     |
| --------------------- | ---------------------------- | ---------------------------- | ------------------------------------------- |
| QUB \<parada\>        | Próximo paso                 | `text` / `text`              | «A → Kerjestin · 3 min (+2 min de retraso)» |
| QUB \<parada\>        | Espera, espera del siguiente | `duration` / `integer`       | 0 … 180 min                                 |
| QUB \<parada\>        | Retraso del próximo paso     | `duration` / `integer`       | 0 … 120 min                                 |
| QUB línea A, QUB City | Tráfico                      | `text` / `text`              | «Tráfico alterado: Ligne 3 - travaux 09/12» |
| QUB línea A, QUB City | Avisos de tráfico en curso   | `counter-sensor` / `integer` | 0 … 20                                      |

Sin salidas en las próximas tres horas, la parada muestra la primera salida de la mañana, con su día («A → Kerjestin · mañana 06:10 (teórico)»); el retraso solo se publica para una salida seguida en tiempo real.

## Disparadores, acciones y widgets

![Los dos widgets: las próximas salidas en Résistance y el tráfico de las líneas (ilustración generada, no una captura de pantalla)](docs/assets/widgets.es.png)

**Desencadenantes de escena** (una vez por transición; la primera lectura es una referencia y no lanza nada):

- **Salida en breve**: una salida de una parada seguida sale dentro de 2, 3, 5, 10, 15 o 20 minutos, según su estimación en tiempo real. Filtros: parada, minutos.
- **Salida suprimida**: un viaje de la próxima hora en una parada seguida se suprime o no para en ella. Filtro: parada.
- **Línea alterada**: una línea seguida pasa a alterada o muy alterada. Filtro: línea.
- **Fin de la incidencia**: ya no hay incidencias en curso en la línea. Filtro: línea.
- **Nuevo aviso de tráfico**: QUB publica una alerta sobre una línea seguida, en curso o próxima. Filtros: línea, tipo (información, incidencia, incidencia grave).

**Acciones de escena**: **próximas salidas** de una parada (línea, destino, espera, hora, tiempo real o no, retraso, la siguiente, una frase) y **tráfico de una línea** (estado, avisos, último aviso, una frase).

**Widgets**: **Salidas QUB** (una parada seguida, varias en una lista, o cualquier parada escrita en los ajustes) y **Tráfico QUB** (las líneas seguidas, las escritas, o las líneas A, B y C por defecto).

Ejemplos:

- Cuando **el autobús A hacia Kerjestin sale de Résistance dentro de 10 minutos** → encender en verde la lámpara de la entrada.
- Cuando **se suprime una salida de tu parada** o **la línea A se desvía** → enviar `{{triggerEvent.data.summary}}` a tu móvil.
- Cada día laborable a las 7:30 → **leer las próximas salidas** de tu parada y que el altavoz de la cocina diga el `summary`.

## Requisitos

- Gladys Assistant **5.3.0** o posterior (widgets y desencadenantes de escena de las integraciones externas, palabras clave y países del catálogo de Gladys 5.3). Las instancias más antiguas no pueden instalar la integración.
- Nada más: los datos abiertos de QUB no piden ni cuenta ni clave.

## Instalación

- **Desde la tienda** de Gladys (Integraciones → Integraciones externas), con un clic, una vez indexada.
- **Desde la URL del repositorio**: `https://github.com/William-De71/gladys-qub-quimper`.
- **Modo desarrollador**: construye la imagen en local (`docker build -t gladys-qub-quimper .`) e instálala desde Gladys.

## Configuración

| Campo                   | Descripción                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Parada (1 a 3)          | Un nombre tal como aparece en la parada («Résistance», «Gare Routière») o un identificador de andén («qmpresi0»). |
| Línea                   | «A», «ligne 3», «P172», «QUB City» o «city». Vacío: todas las líneas de la parada.                                |
| Dirección               | Palabras del destino: «Kerjestin», «Gourvily \| Université». Vacío: ambos.                                        |
| Líneas seguidas         | Hasta seis, separadas por comas: «A, B, 3, QUB City».                                                             |
| Lectura del tiempo real | 30 s, 1 min (por defecto), 2 min o 5 min.                                                                         |
| Idioma de los textos    | Nombres de los dispositivos, resúmenes y salidas de las escenas.                                                  |

Botones: **Probar la conexión**, **Buscar una parada** (identificadores de andén y líneas de cada parada encontrada), **Añadir una parada**, **Quitar una parada**, **Listar las paradas** (las paradas más allá de las tres del formulario, guardadas en la configuración de Gladys) y **Diagnóstico** (escribe las paradas, líneas, horario guardado, últimas salidas, errores y peticiones en la pestaña Registros).

## Uso

1. Escribe de una a tres paradas — más con **Añadir una parada** — (con su línea y dirección si quieres) y las líneas a seguir, y guarda.
2. En la pestaña **Descubrir**, crea los dispositivos «QUB …».
3. Añade los widgets **Salidas QUB** y **Tráfico QUB** a un panel, y crea escenas con los desencadenantes de arriba.

## Desarrollo

```bash
npm install
npm test                       # node --test, nunca toca la red
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg desde docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

En local, el SDK lee `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` y `GLADYS_INTEGRATION_SELECTOR`; `QUB_GTFS_URL`, `QUB_TRIP_UPDATES_URL` y `QUB_ALERTS_URL` dirigen la integración a otras fuentes (un simulador); `DEBUG=gladys-integration-sdk` muestra los registros del SDK y comprueba cada contenido de widget. Las pruebas usan datos abiertos reales de QUB, reducidos (`test/fixtures/`, ODbL): `test/helpers/fixtures.js` construye el zip y codifica los flujos. Las reglas del proyecto están en [CLAUDE.md](CLAUDE.md).

## Proceso de release

![Pipeline de release (ilustración)](docs/assets/release-pipeline.svg)

Cada fusión en `main` lanza la CI y luego calcula la versión según los [Conventional Commits](https://www.conventionalcommits.org/) desde la última etiqueta: `feat` → menor, `fix` / `perf` → parche, `!` o `BREAKING CHANGE` → mayor (una menor antes de 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` solos no publican nada. Se genera la sección del changelog, se sube la etiqueta, se construye la imagen multiarquitectura, luego `main` recibe el commit de release, se crea la GitHub Release y un último job comprueba la imagen pública, el validador de la tienda y el topic.

- El título del pull request se convierte en el commit squash y luego en la línea del changelog: escríbelo en inglés, para el usuario (`pr-title.yml` lo comprueba). No edites nunca `CHANGELOG.md` a mano.
- La 1.0.0 es una decisión: Actions → Release → Run workflow con `release-as: 1.0.0`. `dry-run` muestra la versión y las notas sin publicar nada.
- **Rama protegida**: unos rulesets exigen una pull request en `main` y bloquean las etiquetas `v*`; solo pasan el mantenedor y las deploy keys. La publicación hace push con la deploy key del entorno `release` (secreto `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución lanzada desde otra rama nunca la obtiene. `build.yml` y `github-release.yml` no arrancan con una etiqueta: la publicación los llama, o lánzelos a mano (Actions → Run workflow, con `version` para la imagen) para terminar una publicación.
- Tras la primera release, haz público el paquete `ghcr.io` (Package settings → Change visibility); si no, Gladys no puede descargarlo.

## Solución de problemas

Consulta [docs/es.md](docs/es.md#solución-de-problemas). Informa de los problemas con las versiones de Gladys y de la integración, la parada o línea afectada y las líneas del botón **Diagnóstico**.

## Contribuir

Issues y pull requests bienvenidos. Ejecuta `npm run format:check && npm run lint && npm test` antes de abrir un pull request, y mantén sin cambios todos los identificadores externos y claves guardadas (ver [CLAUDE.md](CLAUDE.md)).

## Seguridad

Consulta [SECURITY.md](SECURITY.md): informa de las vulnerabilidades en privado. La integración no necesita ningún secreto: solo lee datos abiertos públicos, y se ejecuta en solo lectura, con un usuario sin privilegios de root, en su contenedor.

## Capturas por venir

Las imágenes de arriba son ilustraciones, no capturas de pantalla. Las capturas reales irán en `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licencia

[Licencia Apache 2.0](LICENSE) — ver también [NOTICE](NOTICE). El horario, el tiempo real y las alertas son datos abiertos de QUB (Quimper Bretagne Occidentale) bajo la [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/): los widgets muestran la fuente y la hora de cada lectura. Gracias a la documentación y al SDK de Gladys, y a Quimper Bretagne Occidentale por publicar estos datos en tiempo real.

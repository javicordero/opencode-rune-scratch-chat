# Scratch Chat

[English](README.md) · Español

Un plugin nativo para **OpenCode Rune** que inicia una conversación sin un proyecto propio y la
convierte en uno cuando lo merece.

Código y problemas:
[javicordero/opencode-rune-scratch-chat](https://github.com/javicordero/opencode-rune-scratch-chat).

### Plugins relacionados

- [Scratch Chat para OpenCode Desktop (V2)](https://github.com/javicordero/opencode-scratch-chat) - el plugin hermano, para la app de escritorio.

## Por qué Scratch Chat

OpenCode está pensado alrededor de proyectos y, por defecto, exige uno para que el agente empiece
una conversación. El flujo habitual era iterar en ChatGPT o Claude, preparar el prompt y trasladarlo
a OpenCode. ¿Por qué no hacer todo el proceso en OpenCode?

Scratch Chat cubre ese hueco dentro de Rune: un espacio de trabajo scratch compartido, una carpeta
por conversación y una forma de convertir una conversación en proyecto sin perder contexto.

## Qué hace

- **Nuevo chat scratch.** Inicia una conversación sin proyecto asociado: una carpeta propia dentro
  de la raíz compartida, abierta como chat nuevo. Sin diálogo.
- **Nuevo proyecto.** Pide un nombre y una ubicación, crea la carpeta y abre dentro un chat nuevo y
  vacío, listo para trabajar.
- **Convertir en proyecto.** Convierte el chat scratch abierto en un proyecto propio. Una
  conversación en una carpeta dentro de la raíz se copia y la sesión se mueve a la copia; una
  conversación en la raíz misma se mueve a `<ubicación>\<nombre>`. El id y el historial se
  conservan.
- **Grupo Scratch Chats.** El proyecto de la raíz se renombra una vez a **Scratch Chats**, así que
  todas las conversaciones de debajo pertenecen al mismo grupo.
- Disponible en inglés y español.

No todas las conversaciones necesitan convertirse en proyecto: los chats scratch siguen como
carpetas dentro de la raíz compartida, y un proyecto se puede crear en cualquier momento. Scratch
Chat es código abierto (MIT).

## Demo

![Demo de Scratch Chat](docs/media/scratch-chat-rune-teaser.gif)

## Acciones y atajos

Todo está en el grupo de la paleta **Scratch Chats**; las dos acciones de sesión también están en
la sidebar, y las tres acciones principales están en el menú ≡.

| Acción | También en | Atajo |
| --- | --- | --- |
| Nuevo chat scratch | Fila de la sidebar, menú ≡ | `Ctrl+Alt+Shift+N` (macOS: `Cmd+Alt+Shift+N`) |
| Nuevo proyecto | Fila de la sidebar, menú ≡ | `Ctrl+Alt+Shift+M` (macOS: `Cmd+Alt+Shift+M`) |
| Convertir en proyecto | Pastilla del compositor, menú ≡ | `Ctrl+Shift+C` (macOS: `Cmd+Shift+C`) |
| Ajustes de Scratch Chat | Página de ajustes | ninguno |

Dónde está cada superficie:

| Superficie | Qué muestra |
| --- | --- |
| Sidebar, columna izquierda (`sidebar.section`) | Dos filas bajo las acciones nativas: **Nueva sesión scratch** y **Nuevo proyecto** |
| Pastilla del compositor (`convert-pill`) | La cápsula **Convertir** sobre el campo de entrada, mientras la conversación es la raíz misma o una carpeta dentro de ella y no está trabajando |
| Menú ≡ | **Nueva sesión scratch**, **Nuevo proyecto** y **Convertir en proyecto** (bajo Archivo en Windows y Linux, en el menú de la app en macOS) |
| Paleta de comandos | Cuatro comandos en el grupo **Scratch Chats**: nuevo, proyecto, convertir y ajustes |
| Página de ajustes | Carpeta raíz con Mostrar/Cambiar, los interruptores de Git y de la barra de título, y las dos filas de atajos |
| Diálogos | Nuevo proyecto y Convertir en proyecto |
| Ítems de la barra de título | Desactivados por defecto: dos pastillas, **Nuevo chat** y **Nuevo proyecto**, al final de la barra de título en un layout horizontal; con pestañas laterales el host también las dibuja al pie de la sidebar |

Las conversaciones siguen en las listas y pestañas del host; el plugin añade las filas, la
pastilla, los ítems del menú, los comandos y la página de ajustes.

La pastilla del compositor se oculta mientras la conversación está trabajando, y el ítem
Convertir del menú ≡ se desactiva mientras la conversación enrutada no se puede convertir. Las tres
acciones tienen atajos por defecto, y todos se pueden reasignar o borrar en **Ajustes › Atajos** del
host; las filas de la página de ajustes del plugin son solo informativas. El host los guarda en sus
propios ajustes, no en `opencode.json`.

Ningún atajo por defecto usa la forma simple `Ctrl+Alt+<letra>`: en Windows AltGr envía `Ctrl+Alt`,
y un campo de texto con el foco (el compositor, el campo de nombre de un diálogo) recibe la
combinación como texto escrito antes de que se ejecute el atajo global. Por eso Convertir usa
`Ctrl+Shift`, y por eso Nuevo y Proyecto añaden Shift. Nuevo proyecto también evita `mod+alt+p`, que
el host asigna a DemoPause fuera de Windows.

## Ajustes

| Ajuste | Por defecto | Qué hace |
| --- | --- | --- |
| Carpeta raíz | La carpeta de datos del SO: `%LOCALAPPDATA%\Scratch Chat` en Windows, `~/Library/Application Support/Scratch Chat` en macOS, `${XDG_DATA_HOME:-~/.local/share}/Scratch Chat` en Linux | Dónde viven los chats scratch. Se crea al primer uso; cámbiala cuando quieras. **Mostrar** la abre en tu gestor de archivos, **Cambiar** elige otra carpeta. |
| Inicializar Git en proyectos nuevos | Activado | Ejecuta `git init` cuando el flujo Nuevo proyecto crea una carpeta. Desactivado, la carpeta se crea sin repositorio y sin aviso. |
| Mostrar acciones en la barra de título | Desactivado | Añade las dos pastillas de la barra de título. Actívalo si usas pestañas horizontales; en el layout vertical las mismas acciones aparecen también al pie de la sidebar. |
| Atajo de nuevo chat scratch | - | Solo informativo; cambia o borra la combinación en Ajustes › Atajos. |
| Atajo de Convertir en proyecto | - | Solo informativo; cambia o borra la combinación en Ajustes › Atajos. |

Estas preferencias viven en los almacenes propios del plugin, `settings` y `bookkeeping`
(declarados en `plugin.toml`), no en `opencode.json`.

## Requisitos

- **OpenCode Rune** con el contrato de plugins **1.15** o superior (`contract = "1.15"` en
  `plugin.toml`; un host 1.x más nuevo lo ejecuta).
- **Windows, macOS o Linux.** `plugin.toml` declara `os = ["windows", "macos", "linux"]`. Solo
  Windows está verificado en vivo; macOS y Linux están soportados en el código pero pendientes de
  validación real.
- **Git** en el `PATH`. Inicializa el repositorio de la raíz, el destino de una conversión y el
  repositorio de un proyecto nuevo.
- **Windows:** `cmd.exe` y `robocopy` vienen con el sistema, y **PowerShell 5.1** o superior
  ejecuta los scripts `.ps1` de `scripts\`.
- **macOS y Linux:** `sh`, `bash` y **Git** ejecutan [scripts/install.sh](scripts/install.sh)
  (Git Bash también vale en Windows).

## Instalación

Es una instalación por usuario y no necesita permisos de administrador: la carpeta del plugin va
en la carpeta de datos de Rune según el SO: `%APPDATA%\rune-opencode\plugins\scratch-chat` en
Windows, `~/Library/Application Support/rune-opencode/plugins/scratch-chat` en macOS y
`${XDG_DATA_HOME:-~/.local/share}/rune-opencode/plugins/scratch-chat` en Linux.

Desde un clon o un zip descomprimido, el script hace la copia: `scripts/install.ps1` en Windows o
`scripts/install.sh` en macOS y Linux. También puedes copiar la carpeta a mano. Después reinicia
Rune y acepta el aviso de confianza; `--plugin-dir` es solo para desarrollo.
[docs/INSTALL.md](docs/INSTALL.md) tiene la versión larga, además de la desinstalación y la
solución de problemas.

### Instalar con tu agente de IA

Copia este prompt en tu agente de IA:

```text
Instala el plugin Scratch Chat para OpenCode Rune. Si todavía no tienes el repositorio, clona primero https://github.com/javicordero/opencode-rune-scratch-chat (o descarga y descomprime su archivo comprimido). Después copia la carpeta del plugin (la raíz del repositorio, la que contiene plugin.toml) en la carpeta de plugins de Rune: %APPDATA%\rune-opencode\plugins\scratch-chat en Windows, ~/Library/Application Support/rune-opencode/plugins/scratch-chat en macOS, o ${XDG_DATA_HOME:-~/.local/share}/rune-opencode/plugins/scratch-chat en Linux; crea la carpeta si hace falta y deja plugin.toml directamente dentro de ella. No borres nada fuera de esa carpeta del plugin. Cuando termines, avísame de que debo reiniciar OpenCode Rune y aceptar el aviso de confianza (Enable plugin "Scratch Chat"? -> Enable).
```

### Instalar desde un clon o un zip

Desde un clon del repositorio, el script hace la copia:

```powershell
powershell -NoProfile -File scripts\install.ps1
```

```sh
scripts/install.sh
```

Instala en la carpeta de plugins de Rune según el SO (arriba) copiando solo lo que la app carga en
tiempo de ejecución: `plugin.toml`, `init.js`, `app.js`, `src/`, `locales/` y ambos README. Los dos
scripts aceptan las mismas opciones: `-Source`/`--source` apunta a un zip descomprimido,
`-Data`/`--data` a otro perfil de Rune, `-Force`/`--force` actualiza una instalación existente en
su sitio y `-WhatIf`/`--dry-run` la previsualiza:

```powershell
powershell -NoProfile -File scripts\install.ps1 -Source "$env:TEMP\scratch-chat" -Force -WhatIf
```

O copia a mano: crea la carpeta de plugins de Rune según el SO y pon dentro `plugin.toml`,
`init.js`, `app.js`, `src/` y `locales/`, con `plugin.toml` directamente dentro - no un nivel más
abajo. Después reinicia Rune.

Para actualizar, reemplaza esos archivos (`-Force`/`--force` lo hace); tus ajustes y conversaciones
viven en otro sitio y se conservan. Para desinstalarlo en Windows,
[scripts/uninstall.ps1](scripts/uninstall.ps1) elimina la carpeta del plugin y conserva la raíz de
trabajo salvo que pases `-RemoveWorkspaces`; en macOS y Linux, borra la carpeta del plugin a mano.

### El aviso de confianza

La primera vez que Rune carga un plugin instalado que no ha aprobado, pregunta: **Enable plugin
"Scratch Chat"?**, avisando de que el plugin puede leer y cambiar tus archivos, ejecutar programas
y llegar a la red. Elige **Enable** para ejecutarlo, o **Not now** para saltarlo en este arranque.
El consentimiento se guarda por id de plugin y por contenido de los archivos (un SHA-256 de los
archivos instalados): una versión nueva, o cualquier edición, vuelve a preguntar. Un plugin cargado
con `--plugin-dir` nunca pregunta.

Reinicia Rune después de instalar y comprueba **Ajustes > Extensiones > Plugins**:
"Scratch Chat 0.1.0".

## Flujos

### Nueva sesión scratch

Asegura que la raíz existe (con su `.git` si falta), elige una carpeta libre
`<AAAA-MM-DD>-<slug>`, la crea y abre un chat nuevo allí. Sin diálogo. Hoy la carpeta es
`<fecha>-chat` (o `-chat-2`, `-chat-3`… cuando está ocupada), porque la acción no pasa ningún
prompt y el slug cae en `chat`. Muestra **Chat de pruebas listo**. Si falta Git, la raíz no puede
tener su repositorio: avisa de que Git no está instalado y no abre ninguna conversación.

### Nuevo proyecto

El diálogo pide un nombre y una carpeta contenedora (con selector de carpetas), muestra la ruta
final y mantiene el botón principal desactivado hasta que la comprobación pasa. Crea exactamente
una carpeta bajo un padre existente, ejecuta `git init` en ella y abre un chat allí.

- La ubicación por defecto es un padre usable fuera de la raíz scratch: la elección guardada, el
  padre de la raíz o `%LOCALAPPDATA%\Scratch-Chat-Projects`.
- Una carpeta que ya existe se rechaza (*Esa carpeta ya existe. Elige otro nombre.*).
- `git init` **no bloquea**: si falta Git o la carpeta lo rechaza, la carpeta y su chat se crean
  igualmente y un aviso dice **Proyecto creado sin repositorio Git**. No se deshace nada.
- El interruptor **Inicializar Git en proyectos nuevos** puede desactivar del todo la creación del
  repositorio; entonces no se crea ninguno y tampoco se muestra aviso.

### Convertir en proyecto

Se abre desde la pastilla, el menú ≡ o la paleta. Un mismo diálogo, con la carpeta de origen, un
nombre, una ubicación de destino (con selector de carpetas) y la vista previa de la ruta final,
cubre los dos orígenes scratch: una conversación en una carpeta dentro de la raíz y otra en la raíz
misma.

- La conversación debe existir, no debe estar trabajando y su carpeta debe ser la raíz misma o una
  carpeta dentro de ella.
- El destino debe ser una carpeta existente; no puede ser la raíz, una carpeta dentro de ella ni un
  ancestro que la envuelva. Una copia tampoco puede solaparse con el origen en ninguna dirección.
  También debe estar libre: una carpeta que no existe vale, una carpeta vacía existente se
  reutiliza, un archivo y una carpeta no vacía se rechazan.
- Conversación en una carpeta dentro de la raíz: la carpeta se copia a `<ubicación>\<nombre>`, la
  copia recibe un repositorio si no tiene ninguno y la sesión se mueve a la copia.
- Conversación en la raíz misma: se crea `<ubicación>\<nombre>` (o se reutiliza una carpeta vacía
  existente), recibe un repositorio si no tiene ninguno y la sesión se mueve dentro.
- Ambos casos comprueban que el servidor informa del nuevo directorio y conservan el id y el
  historial. La copia termina con **Convertido en proyecto: <nombre>**; el movimiento, con
  **Movido a su propia carpeta**.
- **El origen nunca se elimina y no se elimina nada después de mover.** Si falla la copia o el
  movimiento, el mensaje dice qué pasó. Una copia parcial se deshace solo cuando no era una carpeta
  reutilizada y solo antes de mover la sesión; en el caso de movimiento solo se elimina una carpeta
  creada por esa ejecución, y solo antes de mover. Una vez pedido el movimiento no se elimina nada,
  porque la sesión puede apuntar ya allí.

## Cómo organiza tus archivos

```text
%LOCALAPPDATA%\Scratch Chat\            <- la raíz de trabajo (cambiable en la página de ajustes)
  .git\                                 <- creado una vez, sin commits ni remoto
  2026-12-08-my-chat\                   <- una conversación
  2026-12-08-chat-2\
  2026-12-09-another\                   <- un directorio de trabajo por conversación
```

- El nombre de la carpeta es `<AAAA-MM-DD>-<slug>`: la fecha local y un slug del título o del
  primer prompt (`chat` cuando no hay ninguno), con `-2`, `-3`… cuando el nombre ya existe.
- El plugin escribe **solo** `.git` y carpetas de conversaciones en la raíz: ni `AGENTS.md`, ni
  `.gitignore`, ni archivo marcador. Nunca elimina la raíz ni una carpeta de conversación: una
  conversión fallida solo puede eliminar una carpeta que creó ella misma, antes de mover la sesión.
- El proyecto de la raíz se renombra una vez a **Scratch Chats**; un renombrado posterior del usuario
  se respeta. El grupo solo se ve agrupado cuando la sidebar agrupa por proyecto: eso es un ajuste
  del host ([docs/LIMITATIONS.md](docs/LIMITATIONS.md), punto 8).
- **Es una separación organizativa, no un sandbox de seguridad.** Una raíz implica un único árbol de
  trabajo de git: las herramientas de archivos y la shell llegan a todas las carpetas de debajo, y un
  `AGENTS.md` en la raíz se aplica a todos los chats. Ver
  [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Cómo encaja en Rune

Rune es un host de escritorio y el plugin es un invitado: CommonJS puro cargado desde el disco, sin
paso de compilación, sin bundler y sin `dist` que copiar.

- **Un solo proceso, sin IPC.** El plugin se ejecuta en el mismo proceso de escritorio que la app:
  no hay división main/renderer ni puente Ipc por el que pasar llamadas, a diferencia del plugin de
  OpenCode Desktop V2, que vive en un host de dos procesos.
- **El sistema de archivos del host.** El plugin no abre ningún archivo: `src/fs.js` pide al
  servicio `Process` del host que ejecute las herramientas de shell de la plataforma (`cmd.exe` y
  `robocopy` en Windows, `sh` en macOS y Linux) y `git`, porque las APIs de archivos del workspace
  están limitadas al workspace activo y la raíz scratch vive fuera de él.
- **El servidor HTTP del host.** Las llamadas de sesión y proyecto pasan por `Server.RequestAsync`,
  que ya conoce la dirección y la autenticación del servidor; el plugin no abre ninguna conexión
  propia.
- **El kit de UI del host.** Cada superficie se construye con nodos de `@opencode/ui` en slots que
  publica el host; el plugin no incluye HTML ni CSS y no bifurca el host.

`plugin.toml` es el manifiesto: id, versión, `contract = "1.15"`, entrada `init.js` (la mitad de
ventana) y app `app.js` (la mitad del menubar), más dos almacenes globales, `settings` y
`bookkeeping`.

## Desarrollo

No hay paso de compilación: el plugin es CommonJS puro y se carga tal como está en disco.

```powershell
# Carga la carpeta directamente, recarga al guardar
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" --plugin-dir "<repo>" --plugin-hot

# Tests puros
node --test test/*.test.js

# Comprobación headless del contrato: carga el plugin e imprime lo que registra
$env:RUNE_DIRS_ROOT = "$env:TEMP\opencode\snap-$PID"
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" `
  --plugin-dir "<repo>" --plugin-index --snap "$env:TEMP\opencode\snap.png" 2>&1 |
  Select-String "plugin index:"
```

`--plugin-index` y `--snap` cargan todos los plugins e imprimen lo que registra cada uno, sin
ventana, sin onboarding y sin escribir nada. La salida lista plugins (estado y origen), comandos,
slots, paneles, popovers y páginas de ajustes; los diálogos no salen ahí, así que ábrelos en una
ejecución con ventana. Nunca apuntes una ejecución con ventana y `RUNE_DIRS_ROOT` a un directorio
temporal: una build de release no arranca sidecar y habla con tu propio servidor.

[scripts/validate.ps1](scripts/validate.ps1) ejecuta esas mismas comprobaciones y, con
`-WithServer`, ejercita los flujos contra un servidor privado cuyos datos viven bajo la carpeta
temporal.

### Estructura del repositorio

```text
init.js      mitad de ventana: solo cableado (servicios -> módulos)
app.js       mitad de app: el menubar, a través del contrato scratch-chat.actions
src/         paths, fs, sdk, state, workspaces, projects, convert, group,
             commands, ui, actions, keybinds, menubar, section
locales/     en.json, es.json
test/        suites de node:test para las capas puras
types/       declaraciones de tipos del host
docs/        arquitectura, paridad, limitaciones, instalación, hallazgos, notas de versión
scripts/     install, uninstall, pack, validate
plugin.toml  manifiesto: id, versión, contrato 1.15, almacenes
```

Arquitectura y contratos de módulos: [docs/ARCH.md](docs/ARCH.md).

## Documentación

| Documento | Qué cubre |
| --- | --- |
| [docs/INSTALL.md](docs/INSTALL.md) | Bucle de desarrollo, instalación por usuario, desinstalación, aviso de confianza, verificación y solución de problemas |
| [docs/PARITY.md](docs/PARITY.md) | La especificación de la UI: superficies, cada texto visible, iconos, atajos, reglas de visibilidad y errores |
| [docs/ARCH.md](docs/ARCH.md) | Arquitectura, contratos de módulos y los hechos verificados del host en que se basan |
| [docs/LIMITATIONS.md](docs/LIMITATIONS.md) | Lo que la API del host no puede hacer y lo que el plugin no puede replicar |
| [docs/FINDINGS.md](docs/FINDINGS.md) | El registro de evidencias obtenidas al sondear el host |
| [docs/RELEASE-0.1.0.md](docs/RELEASE-0.1.0.md) | Las notas de la versión 0.1.0 |
| [CHANGELOG.md](CHANGELOG.md) | Notas de versión |

## Licencia

MIT, ver [LICENSE](LICENSE).

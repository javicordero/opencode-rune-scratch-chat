# Scratch Chat

[English](README.md) · Español

Scratch Chat es un plugin nativo de **OpenCode Rune** que convierte "empezar una conversación de
pruebas" en un clic. Cada chat de pruebas tiene su propia carpeta dentro de una única raíz de
trabajo con un solo `.git`, así que la app ve un único proyecto -renombrado **Scratch Chats**-
mientras cada conversación trabaja en su propio directorio. Desde ahí una conversación se puede
promover a proyecto real, y un proyecto real se puede crear en cualquier sitio.

## Plugins relacionados

- [Scratch Chat para OpenCode Desktop (V2)](https://github.com/javicordero/opencode-scratch-chat) - el plugin hermano, para la app de escritorio.
- [Scratch Chat para Rune](https://github.com/javicordero/opencode-rune-scratch-chat) - este plugin.

## Por qué Scratch Chat

OpenCode está pensado alrededor de proyectos y, por defecto, exige uno para que el agente empiece
una conversación. Scratch Chat cubre ese hueco dentro de la app: un espacio de trabajo de pruebas
compartido, una carpeta por conversación y una forma de convertir una conversación en proyecto sin
perder su contexto.

## Qué hace

- **Nueva sesión scratch** - una carpeta propia dentro de la raíz compartida y un chat nuevo abierto
  en ella. Sin diálogo.
- **Nuevo proyecto** - un nombre y una ubicación, una carpeta nueva, un repositorio y un chat dentro.
- **Convertir en proyecto** - promueve una conversación scratch a una carpeta de proyecto propia: si
  la carpeta del chat está dentro de la raíz, se copia y la sesión se mueve a la copia; si la
  conversación está en la raíz misma, se mueve a `<ubicación>\<nombre>`. El id y el historial se
  conservan, y el origen nunca se borra.
- **Grupo Scratch Chats** - el proyecto de la raíz se nombra una vez, así que todas las
  conversaciones de debajo pertenecen al mismo grupo.
- La interfaz está disponible en inglés y español.

## Capturas

![Sidebar con las dos filas de acción de Scratch Chats sobre el grupo Scratch Chats](docs/screenshots/01-sidebar-light.png)

![La pastilla Convertir sobre el compositor](docs/screenshots/03-pill-light.png)

![La página de ajustes del plugin](docs/screenshots/09-settings-light.png)

| Captura | Qué muestra |
| --- | --- |
| [`01-sidebar-light.png`](docs/screenshots/01-sidebar-light.png) | La sidebar con las dos filas de acción sobre el grupo Scratch Chats, tema claro |
| [`02-sidebar-dark.png`](docs/screenshots/02-sidebar-dark.png) | Lo mismo, en tema oscuro |
| [`03-pill-light.png`](docs/screenshots/03-pill-light.png) | La pastilla Convertir sobre el compositor, tema claro |
| [`04-pill-dark.png`](docs/screenshots/04-pill-dark.png) | Lo mismo, en tema oscuro |
| [`05-menu-horizontal-light.png`](docs/screenshots/05-menu-horizontal-light.png) | El menú ≡ abierto con el layout horizontal, tema claro |
| [`06-menu-horizontal-dark.png`](docs/screenshots/06-menu-horizontal-dark.png) | Lo mismo, en tema oscuro |
| [`07-dialog-project.png`](docs/screenshots/07-dialog-project.png) | El diálogo Nuevo proyecto: nombre, ubicación, vista previa de la ruta y botón principal |
| [`08-dialog-convert.png`](docs/screenshots/08-dialog-convert.png) | El diálogo Convertir en proyecto: carpeta de origen, nombre, ubicación, vista previa y botón principal |
| [`09-settings-light.png`](docs/screenshots/09-settings-light.png) | La página de ajustes: raíz con Mostrar/Cambiar, el interruptor de Git y las filas de atajos |
| [`10-settings-dark.png`](docs/screenshots/10-settings-dark.png) | Lo mismo, en tema oscuro |
| [`11-narrow.png`](docs/screenshots/11-narrow.png) | Ventana estrecha: la sidebar se recoge y las filas no tienen sitio |
| [`12-many-tabs.png`](docs/screenshots/12-many-tabs.png) | Muchas pestañas abiertas en la franja de la ventana |

## Dónde está cada acción

| Superficie | Qué muestra |
| --- | --- |
| Sidebar, columna izquierda (`sidebar.section`) | Dos filas bajo las acciones nativas: **Nueva sesión scratch** y **Nuevo proyecto** |
| Pastilla del compositor (`convert-pill`) | La pastilla **Convertir** sobre el campo de entrada, mientras la conversación es la raíz misma o una carpeta dentro de ella y no está trabajando |
| Menú ≡ | **Nueva sesión scratch**, **Nuevo proyecto** y **Convertir en proyecto** (bajo Archivo en Windows y Linux, en el menú de la app en macOS) |
| Paleta de comandos | Cuatro comandos en el grupo **Scratch Chats**: Nuevo chat scratch, Nuevo proyecto, Convertir en proyecto, Ajustes de Scratch Chat |
| Página de ajustes | Carpeta raíz con Mostrar/Cambiar, el interruptor de Git y las dos filas de atajos |
| Diálogos | Nuevo proyecto y Convertir en proyecto |

Las conversaciones siguen en las listas y pestañas del host; el plugin añade las filas, la
pastilla, los ítems del menú, los comandos y la página de ajustes.

## Requisitos

- **OpenCode Rune** con el contrato de plugins **1.15** o superior (`contract = "1.15"` en
  `plugin.toml`).
- **Windows.** La capa de sistema de archivos llama a `cmd.exe` y `robocopy`; otras plataformas no
  están probadas ni soportadas.
- **Git** en el `PATH`. Inicializa el repositorio de la raíz, el destino de una conversión y el
  repositorio de un proyecto nuevo.

## Instalación

Es una instalación por usuario y no necesita permisos de administrador.
[docs/INSTALL.md](docs/INSTALL.md) cubre las tres rutas: el bucle de desarrollo (`--plugin-dir`, sin
instalar nada), la instalación por usuario con [scripts/install.ps1](scripts/install.ps1) y la
desinstalación con [scripts/uninstall.ps1](scripts/uninstall.ps1), además del aviso de confianza y de
cómo comprobar que el plugin se cargó.

### Instalar con tu agente de IA

Copia este prompt en tu agente de IA:

```text
Instala el plugin Scratch Chat para OpenCode Rune. Si todavía no tienes el repositorio, clona primero https://github.com/javicordero/opencode-rune-scratch-chat (o descarga y descomprime su archivo). Después copia la carpeta del plugin (la raíz del repositorio, la que contiene plugin.toml) en %APPDATA%\rune-opencode\plugins\scratch-chat\, creando la carpeta si hace falta y dejando plugin.toml directamente dentro de ella. No borres nada fuera de %APPDATA%\rune-opencode\plugins\scratch-chat\. Cuando termines, avísame de que debo reiniciar OpenCode Rune y aceptar el aviso de confianza (Enable plugin "Scratch Chat"? -> Enable).
```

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

- La ubicación por defecto es un padre usable fuera de la raíz de pruebas: la elección guardada, el
  padre de la raíz o `%LOCALAPPDATA%\Scratch-Chat-Projects`.
- Una carpeta que ya existe se rechaza (*Esa carpeta ya existe. Elige otro nombre.*).
- `git init` **no bloquea**: si falta Git o la carpeta lo rechaza, la carpeta y su chat se crean
  igualmente y un aviso dice **Proyecto creado sin repositorio Git**. No se deshace nada.
- El interruptor **Inicializar Git en proyectos nuevos** puede desactivar del todo la creación del
  repositorio; entonces no se crea ninguno y tampoco se muestra aviso.

### Convertir en proyecto

Se abre desde la pastilla, el menú ≡ o la paleta. El diálogo muestra la carpeta de origen, un
nombre, una ubicación de destino (con selector de carpetas) y la vista previa de la ruta final.
Cubre los dos orígenes scratch: una conversación en una carpeta dentro de la raíz y otra en la raíz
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
- **El origen nunca se borra y no se borra nada después de mover.** Si falla la copia o el
  movimiento, el mensaje dice qué pasó. Una copia parcial se deshace solo cuando no era una carpeta
  reutilizada y solo antes de mover la sesión; en el caso de movimiento solo se elimina una carpeta
  creada por esa ejecución, y solo antes de mover. Una vez pedido el movimiento no se borra nada,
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
  `.gitignore`, ni archivo marcador. Nunca borra la raíz ni una carpeta de conversación: una
  conversión fallida solo puede eliminar una carpeta que creó ella misma, antes de mover la sesión.
- El proyecto de la raíz se renombra una vez a **Scratch Chats**; un renombrado posterior del usuario
  se respeta. El grupo solo se ve agrupado cuando la sidebar agrupa por proyecto: eso es un ajuste
  del host ([docs/LIMITATIONS.md](docs/LIMITATIONS.md), punto 8).

## La frontera de confianza

**Scratch Chat es una separación organizativa de carpetas, no un sandbox de seguridad.** Una raíz
implica un único árbol de trabajo de git: las herramientas resuelven rutas relativas desde la carpeta
de la conversación, pero nada impide que un agente lea o escriba en otro lugar dentro de la raíz, y un
`AGENTS.md` en la raíz llegaría a todos los chats. La lista completa de límites está en
[docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Ajustes

La página de ajustes del plugin contiene:

| Ajuste | Por defecto | Qué hace |
| --- | --- | --- |
| Carpeta raíz | `%LOCALAPPDATA%\Scratch Chat` | Dónde viven las conversaciones. Se crea al primer uso. **Mostrar** la abre en el Explorador; **Cambiar** elige otra carpeta. |
| Inicializar Git en proyectos nuevos | Activado | Ejecuta `git init` cuando Nuevo proyecto crea una carpeta. Desactivado, la carpeta se crea sin repositorio y sin aviso. |
| Atajo de nuevo chat scratch | - | Muestra la combinación efectiva; solo informativa. |
| Atajo de Convertir en proyecto | - | Muestra la combinación efectiva; solo informativa. |

Cambia o borra los atajos en **Ajustes › Atajos** del host; las filas del plugin solo los muestran.

## Atajos de teclado

`mod` es `Ctrl` en Windows y Linux y `Cmd` en macOS.

| Acción | Windows / Linux | macOS | Dónde se muestra |
| --- | --- | --- | --- |
| Nueva sesión scratch | `Ctrl+Alt+Shift+N` | `Cmd+Alt+Shift+N` | Paleta, menú ≡, página de ajustes del plugin, Ajustes › Atajos |
| Nuevo proyecto | `Ctrl+Alt+Shift+M` | `Cmd+Alt+Shift+M` | Paleta, menú ≡, Ajustes › Atajos |
| Convertir en proyecto | `Ctrl+Shift+C` | `Cmd+Shift+C` | Paleta, menú ≡, página de ajustes del plugin, Ajustes › Atajos |
| Ajustes de Scratch Chat | ninguno | ninguno | Paleta, Ajustes › Atajos |

La página de ajustes del plugin dibuja filas de atajos solo para Nueva sesión scratch y Convertir en
proyecto; Nuevo proyecto y Ajustes de Scratch Chat se reasignan en Ajustes › Atajos.

Ningún atajo por defecto usa la forma simple `Ctrl+Alt+<letra>`: en Windows AltGr envía `Ctrl+Alt`,
y un campo de texto con el foco (el compositor, el campo de nombre de un diálogo) recibe la
combinación como texto escrito antes de que se ejecute el atajo global. Por eso Convertir usa
`Ctrl+Shift`, y por eso Nueva y Proyecto añaden Shift. Nuevo proyecto también evita `mod+alt+p`, que
el host asigna a DemoPause fuera de Windows.

## Desarrollo

No hay paso de compilación: el plugin es CommonJS puro y se carga tal como está en disco.

```powershell
# Carga la carpeta directamente, recarga al guardar
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" --plugin-dir "<repo>" --plugin-hot
```

Comprobación headless del contrato: `--snap` y `--plugin-index` cargan todos los plugins e imprimen
lo que registra cada uno, sin ventana, sin onboarding y sin escribir nada.

```powershell
$env:RUNE_DIRS_ROOT = "$env:TEMP\opencode\snap-$PID"
& "$env:LOCALAPPDATA\Programs\OpenCode Rune\opencode-desktop.exe" `
  --plugin-dir "<repo>" --plugin-index --snap "$env:TEMP\opencode\snap.png" 2>&1 |
  Select-String "plugin index:"
```

La salida lista plugins (estado y origen), comandos, slots, paneles, popovers y páginas de ajustes.
Los diálogos no salen ahí; ábrelos en una ejecución con ventana para verlos. Nunca apuntes una
ejecución con ventana y `RUNE_DIRS_ROOT` a un directorio temporal: una build de release no arranca
sidecar y habla con tu propio servidor.

### Estructura del repositorio

```text
init.js      mitad de ventana: solo cableado (servicios -> módulos)
app.js       mitad de app: el menubar, a través del contrato scratch-chat.actions
src/         paths, fs, sdk, state, workspaces, projects, convert, group,
             commands, ui, actions, keybinds, menubar, section
locales/     en.json, es.json
test/        suites de node:test para las capas puras
types/       declaraciones de tipos del host
docs/        arquitectura, paridad, limitaciones, instalación, hallazgos, capturas, notas de versión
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
| [docs/screenshots/README.md](docs/screenshots/README.md) | Índice de las capturas |
| [CHANGELOG.md](CHANGELOG.md) | Notas de versión |

## Licencia

MIT, ver [LICENSE](LICENSE).

> [!IMPORTANT]
> **Obsoleto.** Scratch Chat para OpenCode Desktop nativo (Rune) se mantiene ahora en [opencode-scratch-chat](https://github.com/javicordero/opencode-scratch-chat). Sigue las instrucciones de instalación de ese repositorio. Para actualizar una instalación de Rune, elige el mismo perfil y usa `--force` (Linux) o `-Force` (Windows). La documentación de abajo corresponde a la versión 0.1.0.

<h1 align="center">Scratch Chat</h1>

<p align="center"><strong>Empieza con una conversación, termina con un proyecto.</strong></p>

<p align="center">Un plugin nativo para OpenCode Rune que te permite explorar ideas sin crear un proyecto primero.</p>

<p align="center">
  <a href="LICENSE"><img alt="Licencia: MIT" src="https://img.shields.io/badge/license-MIT-242424?style=flat-square&labelColor=161616"></a>
  <a href="docs/INSTALL.md"><img alt="Plataformas: Windows y Linux" src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20Linux-242424?style=flat-square&labelColor=161616"></a>
  <a href="docs/LIMITATIONS.md"><img alt="Verificado en Windows" src="https://img.shields.io/badge/verified%20on-Windows-242424?style=flat-square&labelColor=161616"></a>
  <a href="plugin.toml"><img alt="Versión 0.1.0" src="https://img.shields.io/badge/version-0.1.0-242424?style=flat-square&labelColor=161616"></a>
  <a href="plugin.toml"><img alt="Contrato de plugins 1.15" src="https://img.shields.io/badge/contract-1.15-242424?style=flat-square&labelColor=161616"></a>
  <a href="https://x.com/javicordero_dev"><img alt="X: @javicordero_dev" src="https://img.shields.io/badge/X-@javicordero__dev-000000?style=flat-square&logo=x&logoColor=white"></a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="https://github.com/javicordero/opencode-scratch-chat">Scratch Chat 2.x</a>
</p>

Por defecto, OpenCode te obliga a iniciar cada sesión dentro de un proyecto.

Cada vez que tenía una idea para un nuevo proyecto, abría una conversación en ChatGPT o Claude, iteraba sobre ella hasta darle forma y, una vez definida, le pedía a la IA que me generase un prompt para llevarlo a OpenCode y comenzar el desarrollo.

¿Por qué no hacer todo este proceso directamente desde OpenCode?

De esta necesidad nace Scratch Chat. Inicia una conversación sin necesidad de tener un proyecto, explora tus ideas y conviértelas en un proyecto cuando estén listas, conservando los archivos y el historial de la conversación.

Sin cambiar de herramienta. Sin copiar prompts. Sin perder el contexto.

![Scratch Chat demo](docs/media/scratch-chat-rune-teaser.gif)

## Características

- **Nuevo chat scratch** — Inicia una conversación sin seleccionar ni crear un proyecto.
- **Convertir en proyecto** — Convierte un chat scratch en un proyecto independiente, conservando sus archivos y el historial de la conversación.
- **Nuevo proyecto** — Crea un proyecto, elige su ubicación, inicializa Git y empieza a trabajar sin salir de Rune.
- **Chats scratch** — Mantén tus conversaciones scratch organizadas dentro de un grupo de proyectos compartido.

## Instalación

### Usar tu agente de IA

Copia y pega este prompt en tu agente:

```text
Instala el plugin Scratch Chat para OpenCode Rune desde https://github.com/javicordero/opencode-rune-scratch-chat usando el script de instalación para mi sistema operativo. Conserva mi configuración y mis espacios de trabajo existentes. Cuando termines, dime que debo reiniciar Rune y aceptar el aviso de confianza del plugin.
```

### Instalación manual

Clona el repositorio:

```sh
git clone https://github.com/javicordero/opencode-rune-scratch-chat.git
cd opencode-rune-scratch-chat
```

**Windows**

```powershell
powershell -NoProfile -File scripts/install.ps1
```

**Linux**

```sh
bash scripts/install.sh
```

Reinicia Rune y selecciona **Enable** cuando se te pida confiar en Scratch Chat. El plugin necesita acceso a tu sistema de archivos y puede ejecutar programas.

Consulta la [guía de instalación](docs/INSTALL.md) para actualizaciones, desinstalación y solución de problemas.

## Atajos

| Acción | Atajo |
| --- | --- |
| Nuevo chat scratch | `Ctrl+Alt+Shift+N` |
| Nuevo proyecto | `Ctrl+Alt+Shift+M` |
| Convertir en proyecto | `Ctrl+Shift+C` |

Los atajos se pueden personalizar en los ajustes de Rune.

También puedes cambiar la ubicación del espacio de trabajo scratch, configurar la inicialización de Git y elegir si se muestran las acciones en la barra de título.

## Compatibilidad

- OpenCode Rune con contrato de plugins 1.15 o una versión 1.x más reciente compatible.
- Windows y Linux.
- Git instalado.

Actualmente verificado en Windows. Linux está pendiente de validación manual.

Los espacios de trabajo scratch ofrecen separación organizativa, no un sandbox de seguridad.

## Documentación

- [Instalación](docs/INSTALL.md)
- [Arquitectura](docs/ARCH.md)
- [Limitaciones](docs/LIMITATIONS.md)
- [Changelog](CHANGELOG.md)

## Autor

Creado y mantenido por Javier Cordero.

Sígueme para nuevos proyectos, desarrollo de software y experimentos con IA.

[GitHub](https://github.com/javicordero) · [X / Twitter](https://x.com/javicordero_dev) · [LinkedIn](https://www.linkedin.com/in/javier-cordero-toscano/)

## Licencia

[MIT](LICENSE)

Un plugin independiente y de código abierto para OpenCode Rune.

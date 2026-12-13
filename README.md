> [!IMPORTANT]
> **Deprecated.** Scratch Chat for native OpenCode Desktop (Rune) is now maintained in [opencode-scratch-chat](https://github.com/javicordero/opencode-scratch-chat). Use its installation instructions. To update an existing Rune installation, select the same profile and use `--force` (Linux) or `-Force` (Windows). The documentation below is for version 0.1.0.

<h1 align="center">Scratch Chat</h1>

<p align="center"><strong>Start with a conversation, end with a project.</strong></p>

<p align="center">A native plugin for OpenCode Rune that lets you explore ideas without creating a project first.</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-242424?style=flat-square&labelColor=161616"></a>
  <a href="docs/INSTALL.md"><img alt="Platforms: Windows and Linux" src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20Linux-242424?style=flat-square&labelColor=161616"></a>
  <a href="docs/LIMITATIONS.md"><img alt="Verified on Windows" src="https://img.shields.io/badge/verified%20on-Windows-242424?style=flat-square&labelColor=161616"></a>
  <a href="plugin.toml"><img alt="Version 0.1.0" src="https://img.shields.io/badge/version-0.1.0-242424?style=flat-square&labelColor=161616"></a>
  <a href="plugin.toml"><img alt="Plugin contract 1.15" src="https://img.shields.io/badge/contract-1.15-242424?style=flat-square&labelColor=161616"></a>
  <a href="https://x.com/javicordero_dev"><img alt="X: @javicordero_dev" src="https://img.shields.io/badge/X-@javicordero__dev-000000?style=flat-square&logo=x&logoColor=white"></a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="https://github.com/javicordero/opencode-scratch-chat">Scratch Chat 2.x</a>
</p>

By default, OpenCode requires you to start every session within a project.

Whenever I had an idea for a new project, I would open ChatGPT or Claude, iterate on the idea until it took shape, and then ask for a prompt to take into OpenCode and start building.

Why not do all of that directly in OpenCode?

That's why I built Scratch Chat. Start a conversation without a project, explore your ideas, and turn it into a project whenever you're ready, keeping your files and conversation history.

No switching tools. No copying prompts. No losing context.

![Scratch Chat demo](docs/media/scratch-chat-rune-teaser.gif)

## Features

- **New Scratch Chat** — Start a conversation without selecting or creating a project.
- **Convert to Project** — Turn a scratch chat into an independent project, keeping its files and conversation history.
- **New Project** — Create a project, choose its location, initialize Git and start working without leaving Rune.
- **Scratch Chats** — Keep your scratch conversations organized within a shared project group.

## Installation

### Using your AI agent

Copy and paste this prompt into your agent:

```text
Install the Scratch Chat OpenCode plugin for Rune from https://github.com/javicordero/opencode-rune-scratch-chat using the installation script for my operating system. Preserve my existing configuration and workspaces. When finished, tell me to restart Rune and accept the plugin trust prompt.
```

### Manual installation

Clone the repository:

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

Restart Rune and select **Enable** when prompted to trust Scratch Chat. The plugin requires access to your filesystem and can execute programs.

See the [installation guide](docs/INSTALL.md) for updates, uninstallation and troubleshooting.

## Shortcuts

| Action | Shortcut |
| --- | --- |
| New Scratch Chat | `Ctrl+Alt+Shift+N` |
| New Project | `Ctrl+Alt+Shift+M` |
| Convert to Project | `Ctrl+Shift+C` |

Shortcuts can be customized in Rune's settings.

You can also change the scratch workspace location, configure Git initialization and choose whether to display actions in the titlebar.

## Compatibility

- OpenCode Rune with plugin contract 1.15 or a compatible newer 1.x version.
- Windows and Linux.
- Git installed.

Currently verified on Windows. Linux is pending manual validation.

Scratch workspaces provide organizational separation, not a security sandbox.

## Documentation

- [Installation](docs/INSTALL.md)
- [Architecture](docs/ARCH.md)
- [Limitations](docs/LIMITATIONS.md)
- [Changelog](CHANGELOG.md)

## Author

Built and maintained by Javier Cordero.

Follow me for new projects, software development and AI experiments.

[GitHub](https://github.com/javicordero) · [X / Twitter](https://x.com/javicordero_dev) · [LinkedIn](https://www.linkedin.com/in/javier-cordero-toscano/)

## License

[MIT](LICENSE)

An independent, open source plugin for OpenCode Rune.

# MCPB CLI

MCPB CLI (`mcpb`) is a Deno-based command line tool and
[Model Context Protocol](https://modelcontextprotocol.io/) (MCP) server. It lets
you install, manage and serve **MCPBay contexts** — shareable packages of
prompts, resources and tools that give LLMs domain-specific capabilities in your
projects.

- **Marketplace, GitHub or local contexts** — install with `mcpb add <source>`
- **MCP server over stdio** — expose every installed context's tools, resources
  and prompts to AI clients (Claude Code, OpenCode, Cursor)
- **Two tool execution strategies** — `local` shell commands and `local-script`
  TypeScript executed in a permission-restricted Deno subprocess
- **Managed environment files** — per-context env sections in `.env.mcpbay`
- **Self-update** — binary replacement with rollback safety

## Quick Start

```bash
# 1. Initialize a project (creates mcp-config.json and MCPB guidelines in AGENTS.md)
mcpb init --create-env

# 2. Install a context from the MCPBay marketplace
mcpb add typescript-utilities

# 3. Connect the MCP server to your AI tool
mcpb install-mcp opencode

# 4. Inspect installed contexts (tools, prompts, resources, permissions)
mcpb contexts-info
```

To run the MCP server manually:

```bash
mcpb start-mcp
```

### CLI Commands

| Command                     | Description                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `mcpb init`                 | Initialize the MCPB project (`--with-claude`, `--create-env`)                                                              |
| `mcpb add <source>`         | Install a context from a slug, GitHub URL/URI or local directory (`--force`, `--env-values`, `--min-dep-age`)              |
| `mcpb remove <slug>`        | Remove an installed context and clean up config, `AGENTS.md` and env sections                                              |
| `mcpb contexts-info`        | List installed contexts, tools, prompts, resources and permissions                                                         |
| `mcpb start-mcp`            | Start the MCP server over stdio                                                                                            |
| `mcpb install-mcp <target>` | Register the MCP server in `claudecode`, `opencode` or `cursor` (`--scope`, `--mcp-name`, `--create-env`, `--min-dep-age`) |
| `mcpb self-update`          | Update the CLI binary to the latest release                                                                                |
| `mcpb --version`            | Print the current version                                                                                                  |

Full command reference:
[`context/resources/CLI_COMMANDS.md`](context/resources/CLI_COMMANDS.md).

## Installing

Pre-compiled binaries are published on the
[GitHub releases page](https://github.com/mcpbay/mcpb/releases/latest):

| Platform        | Binary             |
| --------------- | ------------------ |
| Windows         | `mcpb-windows.exe` |
| Linux (aarch64) | `mcpb-linux-arm`   |
| Linux (x86_64)  | `mcpb-linux-intel` |
| macOS (aarch64) | `mcpb-mac-arm`     |
| macOS (x86_64)  | `mcpb-mac-intel`   |

Download the matching binary, rename it to `mcpb` (`mcpb.exe` on Windows) and
add it to your `PATH`.

### Requirements

- **Deno** (2.x) — required to run TypeScript `local-script` tools and to build
  from source
- **Git** — required for GitHub-sourced contexts
- **Docker** — only if contexts use sandbox execution

## Contexts

A context lives in `context_modules/<slug>/<version>/` as a directory
(`context.json`, `tools/`, `resources/`, `prompts/`) or as a single
`<version>.json` file. Installed contexts are tracked in `mcp-config.json`:

```json
{
  "imports": {
    "typescript-utilities": "1.0.4",
    "my-local-context": {
      "version": "1.0.0",
      "ref": "/path/to/my-local-context",
      "type": "local"
    }
  },
  "envFile": ".env.mcpbay"
}
```

Tools are executed through one of two strategies, tried in order until one
applies:

- **`local`** — runs shell commands with placeholder interpolation (`{{arg.*}}`,
  `{{env.*}}`, `{{CWD}}`, `{{WORKSPACE}}`, ...), timeouts, required-app checks,
  output matching and optional deterministic response caching.
- **`local-script`** — runs TypeScript in a `deno run` subprocess with explicit
  read/write/net/run/env permissions; the result is returned through a unique
  stdout marker so regular logs never corrupt it.

Learn more in:

- [`context/resources/CONCEPT.md`](context/resources/CONCEPT.md) — what MCPB is
  and the ecosystem
- [`context/resources/ARCHITECTURE.md`](context/resources/ARCHITECTURE.md) —
  module layout, data flow and core classes
- [`context/resources/MCP_SERVER.md`](context/resources/MCP_SERVER.md) — MCP
  server lifecycle and built-in tools
- [`context/resources/CONTEXT_SYSTEM.md`](context/resources/CONTEXT_SYSTEM.md) —
  context loading and installation
- [`context/resources/TOOL_STRATEGIES.md`](context/resources/TOOL_STRATEGIES.md)
  — execution strategies and sandboxing
- [`context/resources/INSTALLATION.md`](context/resources/INSTALLATION.md) —
  installation and environment setup
- [`context/resources/SELF_UPDATE.md`](context/resources/SELF_UPDATE.md) —
  self-update mechanism

## Development

This project uses [Deno](https://deno.com/) 2.x. The entry point is `main.ts`
and project configuration lives in `deno.json`.

```bash
# Run the CLI in development
deno task start -- --help

# Type-check, lint, format and test
deno task check
deno task lint
deno task fmt:check
deno task test

# Format code
deno task fmt

# Diagnose context loading
deno task diagnose
```

Development configuration is read from `.env.mcpbay` (see
`.env.mcpbay.example`). Set `ENABLE_LOGS=1` and `LOGS_FOLDER_PATH=<dir>` to
write daily `YYYYMMDD.log` files.

### Building Binaries

```bash
deno task build:windows
deno task build:linux-arm
deno task build:linux-intel
deno task build:mac-arm
deno task build:mac-intel
```

Output binaries are written to `./dist/`. Pushing a `v*` tag triggers
`.github/workflows/release.yml`, which builds every platform binary, generates
checksums and publishes a GitHub release. Pull requests and branch pushes run
lint, format check, type-check and tests via `.github/workflows/ci.yml`.

## License

See [`LICENSE`](LICENSE).

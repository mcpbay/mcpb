---
name: installation
description: Installing MCPB CLI, building from source, and installing the MCP server into AI tools. Read CONCEPT first.
title: Installation
mimeType: text/markdown
---

# MCPB CLI — Installation

## Installing the CLI Binary

MCPB CLI is distributed as a pre-compiled binary for each platform. Download the latest release from GitHub:

```
https://github.com/mcpbay/mcpb/releases/latest
```

Platform binaries:
- Windows: `mcpb-windows.exe`
- Linux (aarch64): `mcpb-linux-arm`
- Linux (x86_64): `mcpb-linux-intel`
- macOS (aarch64): `mcpb-mac-arm`
- macOS (x86_64): `mcpb-mac-intel`

After downloading, rename to `mcpb` (or `mcpb.exe` on Windows) and place it in your PATH.

## Building from Source

MCPB CLI is a Deno project. To build from source:

```bash
# Install Deno: https://deno.com/
# Clone the repository
git clone https://github.com/mcpbay/mcpb.git
cd mcpb

# For Windows
deno task build:windows

# For Linux ARM
deno task build:linux-arm

# For Linux Intel
deno task build:linux-intel

# For macOS ARM
deno task build:mac-arm

# For macOS Intel
deno task build:mac-intel
```

Build output goes to `./dist/`.

### Running in Development

```bash
deno run -A --env-file=.env.mcpbay main.ts
```

### Running Tests

```bash
deno task test
# Equivalent to: deno test -A ./tests
```

## Installing MCP Server into AI Tools

After installing the `mcpb` binary, use `mcpb install-mcp` to install the MCP server:

```bash
# Install to Claude Code (project scope)
mcpb install-mcp claudecode

# Install to OpenCode (project scope)
mcpb install-mcp opencode

# Install to Cursor (project scope)
mcpb install-mcp cursor

# Also create and configure the .env.mcpbay environment file
mcpb install-mcp opencode --create-env

# Install globally (for all projects)
mcpb install-mcp claudecode --scope global

# Custom MCP server name
mcpb install-mcp opencode --mcp-name my-mcpb

# Opt in to a minimum dependency age for the MCP server
mcpb install-mcp opencode --min-dep-age 120
```

When `--min-dep-age` (or `--minimum-dependency-age`) is supplied, the generated MCP configuration appends `--min-dep-age=<value>` to `mcpb start-mcp`. The value accepts minutes (`120`), ISO-8601 durations (`P2D`), RFC3339 timestamps, or `0` to disable the policy.

If the option is omitted, MCPBay uses `0` and disables Deno's 24-hour minimum dependency age default (introduced in Deno 2.9). This keeps contexts that pin freshly published npm/JSR versions loading without spawning a Deno subprocess per tool just to fail their dependency resolution. Opt in explicitly if you want the supply-chain protection.

### Configuration Locations

| Tool | Global Config | Project Config |
|---|---|---|
| Claude Code | `~/.claude.json` | `.mcp.json` |
| OpenCode | `~/.config/opencode/opencode.json` | `opencode.jsonc` |
| Cursor | `~/.cursor/mcp.json` | `.cursor/mcp.json` |

## Initializing a Project

After installing the CLI, initialize a project:

```bash
cd my-project
mcpb init
# With Claude Code support:
mcpb init --with-claude
# Create the .env.mcpbay environment file and configure it:
mcpb init --create-env
```

This creates/updates:
- `AGENTS.md` with MCPB guidelines section
- `mcp-config.json` with empty imports
- With `--create-env`: `.env.mcpbay`, the `envFile` member in `mcp-config.json`, and a `.gitignore` entry when inside a Git repository

When `--create-env` is used, the CLI also warns you to keep `.env.mcpbay` out of server uploads and deployments (for example, adding it to `.vercelignore` on Next.js projects).

## Adding Contexts

```bash
# From MCPBay marketplace (by slug)
mcpb add typescript-utilities

# With specific version
mcpb add typescript-utilities@1.0.4

# From GitHub
mcpb add github://mcpbay/my-context

# From local disk
mcpb add /path/to/my-context

# Force reinstall
mcpb add typescript-utilities --force

# Set environment values while installing
mcpb add typescript-utilities --env-values HOLA=123,API_KEY=sk_...,MODE=sandbox

# Allow recently published dependencies (disable Deno's 24h minimum age)
mcpb add github://mcpbay/my-context --min-dep-age 0
```

`--min-dep-age` (or `--minimum-dependency-age`) is forwarded to every Deno subprocess spawned while loading the context. It accepts minutes (`120`), ISO-8601 durations (`P2D`), RFC3339 timestamps, or `0` to disable the policy. Run `mcpb start-mcp --min-dep-age <value>` (or persist it with `mcpb install-mcp`) to apply the same setting when the MCP server loads and executes contexts at runtime, including marketplace JSON contexts.

If the context declares environment variables (or `--env-values` is supplied), `mcpb add` creates a managed section in `.env.mcpbay` (or the env file configured through `envFile`). The section includes the context slug and version, its description, and a description for every variable. Existing values are preserved when reinstalling or upgrading. Variables come from the optional `variables` array; for local/GitHub contexts, names declared only in `deno.permissions.allowedEnvironments` are used as a fallback and marked as required.

Use `--env-values KEY=value,KEY2=value2` to set values directly while the section is prepared. Supplied values override existing values and defaults, and keys that are not declared by the context are kept under `# Additional variables`. Values cannot contain commas.

`mcpb remove` cleans up that section: it deletes the section when all variables are empty, or comments the whole section when at least one variable has an assigned value.

## Prerequisites

- **Deno runtime** — Required only if installed contexts have TypeScript tools. Install from `https://deno.com/`
- **Git** — Required for GitHub-sourced contexts
- **Docker** — Required for sandbox execution features (if used by contexts)

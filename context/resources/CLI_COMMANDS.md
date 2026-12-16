---
name: cli_commands
description: All CLI commands, their arguments, options, and behavior. Read CONCEPT first.
title: CLI Commands
mimeType: text/markdown
---

# MCPB CLI — CLI Commands

## Overview

The MCPB CLI is built with the `commander` npm package. The entry point is `main.ts`.

## Commands

### `mcpb init`

Initializes the MCPB CLI project in the current directory.

```
mcpb init [options]
```

**Options:**
| Flag | Type | Description |
|---|---|---|
| `--with-claude` | `boolean` | Also injects the MCPB prompt into `CLAUDE.md` |
| `--create-env` | `boolean` | Creates `.env.mcpbay`, links it in `mcp-config.json`, and adds it to `.gitignore` when inside a Git repository |

**Behavior:**
1. Creates/updates `AGENTS.md` with the "CRITICAL MCPB MCP GUIDELINES" section
2. If `--with-claude`: creates/updates `CLAUDE.md` with the required prompt
3. If `CLAUDE.md` exists but `--with-claude` was not provided: warns the user
4. Creates `mcp-config.json` with `{ "imports": {} }` if it does not exist. With `--create-env`, the config also includes `"envFile": ".env.mcpbay"`
5. If `--create-env`: creates `.env.mcpbay` if missing, patches an existing `mcp-config.json` without `envFile`, appends the env file path to `.gitignore` when an active Git repository is detected, and warns about excluding it from deployments (for example, `.vercelignore` on Next.js projects)
6. Prints marketplace URL: `https://mcpbay.io/marketplace`

### `mcpb add <source>`

Installs a new context from a slug, GitHub URL, or local disk path.

```
mcpb add <source> [options]
```

**Arguments:**
| Arg | Description |
|---|---|
| `source` | Context slug (e.g., `typescript-utilities`), slug with version (e.g., `typescript-utilities@1.0.4`), GitHub URL, or disk path |

**Options:**
| Flag | Type | Default | Description |
|---|---|---|---|
| `-c, --config <path>` | `string` | `./mcp-config.json` | Path to the config file |
| `-f, --force` | `boolean` | `false` | Forces reinstallation |
| `--env-values <values>` | `string` | - | Comma-separated `KEY=value` pairs written to the context's env section, e.g. `HOLA=123,API_KEY=sk_...` |
| `--min-dep-age, --minimum-dependency-age <value>` | `string` | `0` | Minimum age for npm/JSR dependencies, forwarded to Deno's `--min-dep-age`. Accepts minutes (`120`), ISO-8601 durations (`P2D`), RFC3339 timestamps, or `0` to disable the policy. MCPBay disables Deno's 24-hour default to keep contexts that pin freshly published versions working |

**Source Detection Logic:**
1. If the source matches a GitHub URL pattern → `downloadAndInstallContextByGitHub()`
2. If the source is a directory containing `context.json` → `installContextFromDisk()`
3. Otherwise → `downloadAndInstallContextBySlug()` via MCPBay API

**Post-install:**
- If the context declares environment variables or `--env-values` is supplied, creates or updates a managed section for the context in the configured env file. If the config has no `envFile`, the CLI creates `.env.mcpbay`, links it in `mcp-config.json`, and adds it to `.gitignore` when inside a Git repository. Variables are read from the optional `variables` array; for local/GitHub contexts, names declared only in `deno.permissions.allowedEnvironments` are used as a fallback and marked as required.
- Each section starts with a commented header such as `# MCPBay context: arroz-con-pollo-api@1.0.0`, followed by the context description and a commented description for every variable with its `(required)`, `(optional)`, or `(fixed)` flag. A closing `# End MCPBay context: arroz-con-pollo-api` line delimits the section.
- Existing variable values are preserved when reinstalling the context or updating its version.
- `--env-values` overrides existing values and defaults for the supplied keys. Keys that are not declared by the context are kept under `# Additional variables`. Values cannot contain commas.
- `--min-dep-age` (or `--minimum-dependency-age`) is forwarded to every Deno subprocess spawned while loading the context. Deno 2.9+ applies a 24-hour minimum dependency age by default; MCPBay passes `0` unless a value is configured, so recently published npm/JSR versions used by a context do not block loading. Opt in with a value such as `120` (minutes) or `P2D` (two days).
- If the context has TypeScript tools and Deno is not installed, prints installation instructions

### `mcpb remove <slug>`

Removes an installed context by slug.

```
mcpb remove <slug> [options]
```

**Options:**
| Flag | Type | Default | Description |
|---|---|---|---|
| `-c, --config <path>` | `string` | `./mcp-config.json` | Path to the config file |

**Behavior:**
1. Deletes the context files from `context_modules/<slug>/`
2. Removes the slug from `mcp-config.json`
3. Removes the MCPBay prompt section for the context from `AGENTS.md`
4. Cleans the context's environment variable section from the configured `envFile`:
   - If all variables are empty, the section is deleted.
   - If any variable has an assigned value, the whole section is commented so the values are preserved.
   - Re-adding the context restores the section and keeps the previous values.

### `mcpb start-mcp`

Starts the MCP server over stdio transport.

```
mcpb start-mcp [options]
```

**Options:**
| Flag | Type | Default | Description |
|---|---|---|---|
| `-c, --config <path>` | `string` | `./mcp-config.json` | Path to the config file |
| `--min-dep-age, --minimum-dependency-age <value>` | `string` | `0` | Minimum age for npm/JSR dependencies used while loading and executing contexts, forwarded to Deno's `--min-dep-age`. Defaults to `0` (disabled) so recently published dependencies do not block context loading |

**Behavior:**
1. Loads all contexts from `mcp-config.json` via `loadContextsFromConfigFile()`
2. Creates `McpServerContext` with the loaded contexts
3. Creates `StdioTransport` and `EasyMCPServer`
4. Calls `server.start()` — begins listening for MCP messages on stdin/stdout

### `mcpb install-mcp <target>`

Installs the MCPB MCP server into an AI tool's configuration.

```
mcpb install-mcp <target> [options]
```

**Arguments:**
| Arg | Values | Description |
|---|---|---|
| `target` | `claudecode`, `opencode`, `cursor` | The AI tool to install into |

**Options:**
| Flag | Type | Default | Description |
|---|---|---|---|
| `--mcp-name <name>` | `string` | `mcpb` | Name for the MCP server (must be kebab-case) |
| `--scope <scope>` | `global`, `project` | `project` | Installation scope |
| `--create-env` | `boolean` | `false` | Creates `.env.mcpbay`, links it in `mcp-config.json`, updates `.gitignore`, and warns about deployment ignores. Only applies to `project` scope |
| `--min-dep-age, --minimum-dependency-age <value>` | `string` | `0` | Adds `--min-dep-age=<value>` to the generated `start-mcp` command. Omit it to use MCPBay's default (`0`, disabled); pass a value such as `120` or `P2D` to opt in to the policy |

When `--create-env` is used with `project` scope, it creates `.env.mcpbay` if missing, creates or patches `mcp-config.json` with `"envFile": ".env.mcpbay"`, adds the env file path to `.gitignore` when an active Git repository is detected, and prints a warning to exclude the file from server uploads (for example, via `.vercelignore` on Next.js projects).

**Installation Paths:**

| Target | Global Config | Project Config |
|---|---|---|
| Claude Code | `~/.claude.json` | `.mcp.json` |
| OpenCode | `~/.config/opencode/opencode.json` | `opencode.jsonc` |
| Cursor | `~/.cursor/mcp.json` | `.cursor/mcp.json` |

**Config Structure for Each Target:**

ClaudeCode & Cursor:
```json
{
  "mcpServers": {
    "mcpb": {
      "command": "mcpb",
      "args": ["start-mcp"]
    }
  }
}
```

OpenCode:
```json
{
  "mcp": {
    "mcpbay": {
      "enabled": true,
      "type": "local",
      "command": ["mcpb", "start-mcp"],
      "environment": {}
    }
  }
}
```

When `--min-dep-age` is supplied, it is appended as a single argument, for example `"args": ["start-mcp", "--min-dep-age=120"]` or `"command": ["mcpb", "start-mcp", "--min-dep-age=120"]`. If it is omitted, `start-mcp` disables Deno's default policy (`0`) so contexts with recently published dependencies keep loading.

### `mcpb contexts-info`

Displays information about all installed contexts.

```
mcpb contexts-info [options]
```

**Options:**
| Flag | Type | Default | Description |
|---|---|---|---|
| `-c, --config <path>` | `string` | `./mcp-config.json` | Path to the config file |
| `--min-dep-age, --minimum-dependency-age <value>` | `string` | `0` | Minimum age for npm/JSR dependencies used while loading and executing contexts, forwarded to Deno's `--min-dep-age`. Defaults to `0` (disabled) so recently published dependencies do not block context loading |

**Output includes:** tools, prompts, resources, names, versions, and permissions per context.

### `mcpb self-update`

Updates the MCPB CLI tool to the latest version.

```
mcpb self-update
```

See the **SELF_UPDATE** resource for detailed behavior.

### `mcpb --version` / `mcpb -v`

Prints the current version (from `deno.json`).

### `mcpb --help`

Prints help information with all available commands.

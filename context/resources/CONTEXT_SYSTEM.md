---
name: context_system
description: How contexts are loaded from config file, disk, GitHub, and the MCPBay marketplace. How tools/resources/prompts are mapped. Read ARCHITECTURE first.
title: Context System
mimeType: text/markdown
---

# MCPB CLI — Context System

## Context Storage Formats

### JSON-based Context
A single `.json` file at `context_modules/<slug>/<version>.json` containing the full `ContextVersion` object with all tools, resources, and prompts embedded.

### Directory-based Context
A directory at `context_modules/<slug>/<version>/` with the standard context structure:
```
<version>/
  context.json
  deno.json
  tools/
    my-tool.ts
  resources/
    MY_RESOURCE.md
    dynamic.ts
  prompts/
    my-prompt.md
```

## Loading Process (`loadContextsFromConfigFile`)

1. Reads `mcp-config.json` (or specified config path)
2. Iterates over `config.imports` entries
3. For each entry, calls `loadContext(slug, versionOrImport, options)`

### `loadContext` Logic

```typescript
function loadContext(context, versionOrImport, options) {
  // 1. Try JSON file first
  const jsonPath = `context_modules/${slug}/${version}.json`;
  if (exists(jsonPath)) return readJsonFromFile(jsonPath);

  // 2. Try directory-based context
  const dirPath = `context_modules/${slug}/${version}/`;
  if (exists(dirPath)) return loadContextFromDirectory(dirPath);

  // 3. Download if allowed (doNotDownload = false)
  await downloadAndInstallContextBySlug(...)
  return readJsonFromFile(jsonPath);
}
```

### Directory Context Mapping (`loadContextFromDirectory`)

When loading a directory-based context, each tool/resource/prompt is mapped:

**Tools:** Each `.ts` file is read and its code is embedded into the tool config as a `local-script` strategy. The tool's permissions come from `context.json`'s `deno` field.

**Resources:**
- Markdown `.md` files: parsed for YAML frontmatter (`name`, `description`, `title`, `mimeType`)
- TypeScript `.ts` files: executed dynamically at read time

**Prompts:**
- Markdown `.md` files: parsed for YAML frontmatter and content
- Content becomes the prompt's user message text

## Installation Sources

### MCPBay Marketplace (Slug)
```
mcpb add my-context
mcpb add my-context@1.0.0
```
- Downloads from `https://papi.mcpbay.io/v1/mcp/download/<slug>`
- Requires optional `MCPBAY_API_KEY` env var for private contexts
- Saves as JSON file: `context_modules/<slug>/<version>.json`
- Normalizes slug: `slug@version` → `{ slug: "slug", version: "1.0.0" }`
- Injects the context's `prompt` into `AGENTS.md` via `MdManager`

### GitHub Repository
```
mcpb add github://owner/repo
mcpb add https://github.com/owner/repo/tree/branch/path
mcpb add git@github.com:owner/repo.git
```
- Uses `@mcpbay/contexts-manager`'s `loadContextFromGitHub()` with GitHub Contents API
- Supports private repos with `GITHUB_TOKEN` env var
- Downloads entire directory, saves as directory-based context
- Config ref: `{ version, ref: "github://...", type: "remote" }`

### Local Disk
```
mcpb add /path/to/context
```
- Uses `@mcpbay/contexts-manager`'s `MCPContext` to load context
- Copies files to `context_modules/<slug>/<version>/`
- Config ref: `{ version, ref: "/path/to/context", type: "local" }`

## Config File (`mcp-config.json`)

```json
{
  "imports": {
    "typescript-utilities": "1.0.4",
    "git-changelog": "1.0.0",
    "my-custom-context": {
      "version": "1.0.0",
      "ref": "github://mcpbay/awesome-context",
      "type": "remote"
    },
    "local-context": {
      "version": "1.0.0",
      "ref": "/home/user/my-context",
      "type": "local"
    }
  },
  "envFile": ".env.mcpbay",
  "env": {
    "MCPBAY_API_KEY": "sk-...",
    "API_HOST": "https://custom-api.mcpbay.io"
  }
}
```

## Context Environment Variable Sections

When `mcpb add` installs a context that declares environment variables (or when `--env-values` is supplied), it writes a managed section to the env file configured in `mcp-config.json`. If no env file is configured, it creates `.env.mcpbay`, links it through `envFile`, and adds it to `.gitignore` when inside a Git repository.

Contexts can declare variable metadata in the optional top-level `variables` array. For local and GitHub contexts that only list names in `deno.permissions.allowedEnvironments`, MCPB uses those names as a fallback and marks them as required. Add a `variables` entry when you need a description, default value, or optional flag.

Example section:

```dotenv
# MCPBay context: arroz-con-pollo-api@1.0.0
# Lets the LLM order arroz con pollo.
#
# ARROZ_API_URL (required)
#   Base URL of the arroz con pollo API.
ARROZ_API_URL=
#
# ARROZ_API_KEY (required)
#   API key used for authentication.
ARROZ_API_KEY=
#
# ARROZ_FLAVOR (optional)
#   Preferred flavor.
ARROZ_FLAVOR=paisa
# End MCPBay context: arroz-con-pollo-api
```

- The header includes the context slug and version.
- The footer marks the end of the managed section so variables added later in the file are left untouched.
- Each variable is preceded by its name, required/optional/fixed flags, and description.
- Defaults declared by the context are written as the initial value.
- `mcpb add <source> --env-values KEY=value,KEY2=value2` writes the supplied values directly, overriding existing values and defaults. Keys that are not declared by the context are kept under `# Additional variables`. Values cannot contain commas.
- If a variable is already defined in another active section (or at the top level of the env file), the existing value is reused so installing a second context does not overwrite it with an empty value.
- Reinstalling or upgrading a context preserves values already assigned to variables.
- Manual variables added inside a managed section are preserved under an `# Additional variables` comment.

When `mcpb remove <slug>` is executed:

- If every variable in the context section has an empty value, the section is deleted.
- If at least one variable has an assigned value, the entire section is commented so the values are not lost.
- Adding the context again reactivates the section and keeps its values.

## AGENTS.md Injection

When a context is installed and has a `prompt` or `agents` property:
1. `MdManager` opens `AGENTS.md` in the workspace root
2. It creates/updates a section titled `MCPBay - \`<slug>\` prompt`
3. If the section content hasn't changed, it skips the write
4. This allows the LLM to see usage instructions for the installed context

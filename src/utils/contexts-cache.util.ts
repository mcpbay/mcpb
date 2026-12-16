import { getDirname } from "./get-dirname.util.ts";
import { resolvePath } from "./resolve-path.util.ts";
import type { IMcpPackage } from "../interfaces/mcp-package.interface.ts";
import type { ILoadableServerContext } from "../classes/mcp-server-context.class.ts";

const CACHE_VERSION = "1";
const CONTEXT_FILES = ["context.json", "deno.json", "deno.lock", "AGENTS.md"];
const CONTEXT_DIRS = ["tools", "resources", "prompts"];

interface ICachedContexts {
  signature: string;
  contexts: ILoadableServerContext[];
}

const cache = new Map<string, ICachedContexts>();

export interface IContextsSignatureOptions {
  minDepAge?: string;
}

function statPath(path: string): string {
  try {
    const stat = Deno.statSync(path);
    const kind = stat.isDirectory ? "dir" : "file";

    return `${kind}:${stat.size}:${stat.mtime?.getTime() ?? 0}`;
  } catch {
    return "missing";
  }
}

function collectTree(
  root: string,
  relative = "",
  entries: string[] = [],
): string[] {
  const current = relative ? `${root}/${relative}` : root;

  let dirEntries: Deno.DirEntry[];

  try {
    dirEntries = [...Deno.readDirSync(current)];
  } catch {
    entries.push(`${relative || "."}:unreadable`);
    return entries;
  }

  for (const entry of dirEntries) {
    const entryRelative = relative ? `${relative}/${entry.name}` : entry.name;
    const entryPath = `${root}/${entryRelative}`;

    if (entry.isDirectory) {
      collectTree(root, entryRelative, entries);
    } else if (entry.isFile) {
      entries.push(`${entryRelative}:${statPath(entryPath)}`);
    }
  }

  return entries;
}

function statTree(path: string): string {
  try {
    const stat = Deno.statSync(path);

    if (!stat.isDirectory) {
      return statPath(path);
    }
  } catch {
    return "missing";
  }

  return collectTree(path).sort().join(";");
}

/**
 * Builds a cheap fingerprint of everything that can change the result of
 * loading the contexts of a config file. It is based on file metadata instead
 * of file contents so it stays fast even for contexts with hundreds of tools.
 */
export function getContextsSignature(
  configPath: string,
  config: IMcpPackage,
  options: IContextsSignatureOptions = {},
): string {
  const resolvedConfigPath = resolvePath(configPath);
  const configDir = getDirname(resolvedConfigPath);
  const contextModulesPath = `${configDir}/context_modules`;
  const envFilePath = config.envFile ? resolvePath(config.envFile) : undefined;

  const parts = [
    `v${CACHE_VERSION}`,
    `config:${statPath(resolvedConfigPath)}`,
    `config-json:${JSON.stringify(config)}`,
    `cwd:${Deno.cwd()}`,
    `min-dep-age:${options.minDepAge ?? "default"}`,
    `env-file:${
      envFilePath ? `${envFilePath}:${statPath(envFilePath)}` : "missing"
    }`,
  ];

  for (const [slug, versionOrImport] of Object.entries(config.imports)) {
    const version = typeof versionOrImport === "string"
      ? versionOrImport
      : versionOrImport.version;
    const basePath = `${contextModulesPath}/${slug}/${version}`;

    parts.push(`import:${slug}@${version}`);
    parts.push(`json:${statPath(`${basePath}.json`)}`);

    for (const file of CONTEXT_FILES) {
      parts.push(`${file}:${statPath(`${basePath}/${file}`)}`);
    }

    for (const dir of CONTEXT_DIRS) {
      parts.push(`${dir}:${statTree(`${basePath}/${dir}`)}`);
    }
  }

  return parts.join("|");
}

export function getCachedContexts(
  configPath: string,
  signature: string,
): ILoadableServerContext[] | undefined {
  const key = resolvePath(configPath);
  const cached = cache.get(key);

  if (!cached || cached.signature !== signature) {
    return undefined;
  }

  return cached.contexts;
}

export function setCachedContexts(
  configPath: string,
  signature: string,
  contexts: ILoadableServerContext[],
): void {
  cache.set(resolvePath(configPath), { signature, contexts });
}

export function clearContextsCache(): void {
  cache.clear();
}

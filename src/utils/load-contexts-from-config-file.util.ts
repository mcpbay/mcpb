import { loadContext } from "./load-context.util.ts";
import { loadConfigFile } from "./load-config-file.util.ts";
import type { ILoadableServerContext } from "../classes/mcp-server-context.class.ts";
import { writeLog } from "./write-log.util.ts";
import {
  getCachedContexts,
  getContextsSignature,
  setCachedContexts,
} from "./contexts-cache.util.ts";

export interface ILoadContextsFromConfigFileOptions {
  /**
   * Minimum age for npm/JSR dependencies, forwarded to Deno's `--min-dep-age`.
   */
  minDepAge: string;
  /**
   * Ignores the in-memory cache and reloads every context. Useful after
   * installing or removing contexts from the same process.
   */
  forceReload?: boolean;
}

export async function loadContextsFromConfigFile(
  configPath: string,
  create = true,
  options: Partial<ILoadContextsFromConfigFileOptions> = {},
): Promise<ILoadableServerContext[]> {
  const contexts: ILoadableServerContext[] = [];
  const config = loadConfigFile(configPath, { create, reload: true });
  const signature = getContextsSignature(configPath, config, {
    minDepAge: options.minDepAge,
  });

  if (!options.forceReload) {
    const cachedContexts = getCachedContexts(configPath, signature);

    if (cachedContexts) {
      writeLog(`loadContextsFromConfigFile: cache hit (${configPath})`);

      return cachedContexts;
    }
  }

  for (const [slug, versionOrImport] of Object.entries(config.imports)) {
    const context = await loadContext(
      slug,
      versionOrImport,
      {
        configPath,
        doNotDownload: true,
        minDepAge: options.minDepAge,
      },
    );

    if (context) {
      contexts.push(context);
      writeLog(`loadContextsFromConfigFile: contexts.push(${context.name})`);
    }
  }

  setCachedContexts(configPath, signature, contexts);

  writeLog(`return ${contexts.map((c) => c.name).join(", ")}`);

  return contexts;
}

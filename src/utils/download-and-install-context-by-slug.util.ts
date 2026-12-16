import { MdManager } from "../classes/md-manager.class.ts";
import { IMcpPackage } from "../interfaces/mcp-package.interface.ts";
import type { IContextEnvMetadata } from "../types/context-env-metadata.type.ts";
import { ContextVersion } from "../types/context-version.type.ts";
import { ToolLocalScriptStrategyConfig } from "../types/tool-local-script-strategy-config.type.ts";
import { compareVersions } from "./compare-versions.util.ts";
import {
  createContextEnvMetadata,
  readContextEnvMetadataFromVersionFile,
} from "./context-env-metadata.util.ts";
import { crashIfNot } from "./crash-if-not.util.ts";
import { downloadContext } from "./download-context.util.ts";
import { exists } from "./exists.util.ts";
import { getAgentsMdPath } from "./get-agents-md-path.util.ts";
import { loadConfigFile } from "./load-config-file.util.ts";
import { loadContext } from "./load-context.util.ts";
import { saveConfiFile } from "./save-config-file.util.ts";
import { saveContext } from "./save-context.util.ts";

export interface IDownloadAndInstallContextBySlugOptions {
  configPath: string;
  contextModulesPath: string;
  silent?: boolean;
  config?: IMcpPackage;
  force?: boolean;
  /**
   * Minimum age for npm/JSR dependencies, forwarded to Deno's `--min-dep-age`.
   */
  minDepAge?: string;
}

export interface IDownloadAndInstallContextBySlugResponse {
  /**
   * `true` when the installed context contains TypeScript tools.
   */
  hasTypeScriptScripts: boolean;
  /**
   * Variables declared by the context, used to write its env section.
   */
  envMetadata?: IContextEnvMetadata;
}

function normalizeSlug(slug: string) {
  const slugContainsVersion = slug.includes("@");
  let contextSlug = { slug, version: "latest", fullSlug: `${slug}@latest` };

  if (slugContainsVersion) {
    const [_slug, version] = slug.split("@");

    crashIfNot(_slug, "Invalid slug: empty slug.");
    crashIfNot(version, "Invalid slug version: empty version.");

    contextSlug = { slug: _slug, version, fullSlug: `${_slug}@${version}` };
  }

  return contextSlug;
}

function checkToolScripts(contextVersion: ContextVersion) {
  const hasTypeScriptScripts = contextVersion.tools.some((tool) => {
    for (const executionStrategy of tool.execution) {
      if (executionStrategy.type === "local-script") {
        const config = executionStrategy
          .config as ToolLocalScriptStrategyConfig;

        return config.language === "ts";
      }
    }
  });

  return hasTypeScriptScripts;
}

export async function downloadAndInstallContextBySlug(
  slug: string,
  options: IDownloadAndInstallContextBySlugOptions,
): Promise<IDownloadAndInstallContextBySlugResponse> {
  const { contextModulesPath, force } = options;
  const config = options.config ?? loadConfigFile(options.configPath);
  const isContextPresent = !!config.imports[slug];

  const log = (...args: unknown[]) => {
    if (options?.silent) {
      return;
    }

    console.log(...args);
  };

  const { slug: realSlug, version: realVersion, fullSlug } = normalizeSlug(
    slug,
  );
  const currentContextVersion = config.imports[realSlug];
  const isCurrentVersionAString = typeof currentContextVersion === "string";

  if (isContextPresent && !force) {
    if (!isCurrentVersionAString) {
      log(
        `Context "${slug}" was installed from a different source. Use --force to reinstall.`,
      );

      return { hasTypeScriptScripts: false };
    }

    if (realVersion !== "latest") {
      const comparison = compareVersions({
        current: currentContextVersion as string,
        latest: realVersion,
      });

      if (comparison === 0) {
        log(`Context "${slug}" already exists.`);
        log(
          `Use \`mcpb add ${fullSlug} --force\` to force the context installation.`,
        );

        const contextVersion = await loadContext(slug, realVersion, {
          configPath: options.configPath,
          doNotDownload: true,
          minDepAge: options.minDepAge,
        });

        if (!contextVersion) {
          console.error(
            `Error loading context version '${fullSlug}': Context version does not exists in disk.`,
          );
          return { hasTypeScriptScripts: false };
        }

        const hasTypeScriptScripts = contextVersion.tools.length > 0;
        const envMetadata = readContextEnvMetadataFromVersionFile(
          `${contextModulesPath}/${realSlug}/${currentContextVersion}.json`,
          realSlug,
        );

        return {
          hasTypeScriptScripts,
          envMetadata: envMetadata ?? undefined,
        };
      } else if (comparison < 0) {
        log(`Context "${fullSlug}" is out of date.`);
        log(
          `Use \`mcpb add ${fullSlug} --force\` to force the context installation.`,
        );

        return { hasTypeScriptScripts: false };
      }
    }
  }

  log(`Downloading ${fullSlug}...`);

  const contextVersion = await downloadContext(fullSlug);

  if (!contextVersion) {
    console.error(`Error downloading context version.`);
    console.error(JSON.stringify(contextVersion));

    return { hasTypeScriptScripts: false };
  } else {
    log(`Context ${fullSlug} downloaded successfully.`);
  }

  const envMetadata = createContextEnvMetadata({
    slug: realSlug,
    version: contextVersion.version,
    description: contextVersion.description ??
      contextVersion.context?.description,
    variables: contextVersion.variables,
  });

  if (!exists(contextModulesPath, true)) {
    Deno.mkdirSync(contextModulesPath);
  }

  const contextFolderPath = `${contextModulesPath}/${realSlug}`;
  const contextVersionPath =
    `${contextFolderPath}/${contextVersion.version}.json`;
  config.imports[realSlug] = contextVersion.version;

  if (exists(contextFolderPath, true)) {
    if (exists(contextVersionPath) && !force) {
      log(`Context "${slug}" already exists.`);
      log(
        `Use \`mcpb add ${fullSlug} --force\` to force the context installation.`,
      );
      const hasTypeScriptScripts = checkToolScripts(contextVersion);
      return { hasTypeScriptScripts, envMetadata };
    }
  } else {
    Deno.mkdirSync(contextFolderPath);
  }

  saveContext(contextVersion, contextVersionPath);
  log(`Context "${slug}" added successfully.`);
  saveConfiFile(config, options.configPath);

  const agentsMdPath = getAgentsMdPath();
  const mdManager = new MdManager(agentsMdPath);
  const contextVersionPrompt = contextVersion.prompt;

  if (contextVersionPrompt) {
    const contextVersionPromptTitle = `MCPBay - \`${realSlug}\` prompt`;
    log(`Injectable prompt detected  for context '${slug}'.`);

    /**
     * Alex: this means the context was previously found on disk before install it.
     */
    if (isContextPresent) {
      log(`Previous prompt found for context '${slug}'. Updating it...`);
    } else {
      log(`Injecting '${fullSlug}' prompt into 'AGENTS.md' file.`);
    }

    mdManager.creteIfNotExists().updateOrCreateSection(
      contextVersionPromptTitle,
      contextVersionPrompt,
      {
        onCreated: (section) =>
          log(`Section '${section.title}' added to 'AGENTS.md' file.`),
        onSameContent: (section) =>
          log(
            `Section '${section.title}' in 'AGENTS.md' already contains the required prompt to work correctly.`,
          ),
        onUpdated: (section) =>
          log(
            `Section '${section.title}' in 'AGENTS.md' updated and required prompt content added.`,
          ),
      },
    );
  }

  const hasTypeScriptScripts = checkToolScripts(contextVersion);

  return { hasTypeScriptScripts, envMetadata };
}

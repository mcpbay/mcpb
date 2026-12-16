import {
  loadContextFromGitHub,
  type MCPContext,
} from "@mcpbay/contexts-manager";
import type {
  IContextConfig,
  ILoadContextFromGitHubArguments,
} from "@mcpbay/contexts-manager";
import { toGithubUri } from "./parse-github-source.util.ts";
import { loadConfigFile } from "./load-config-file.util.ts";
import { saveConfiFile } from "./save-config-file.util.ts";
import { exists } from "./exists.util.ts";
import { getAgentsMdPath } from "./get-agents-md-path.util.ts";
import { MdManager } from "../classes/md-manager.class.ts";
import type { IMcpPackage } from "../interfaces/mcp-package.interface.ts";
import type { IContextEnvMetadata } from "../types/context-env-metadata.type.ts";
import {
  createContextEnvMetadata,
  type IContextJsonWithVariables,
} from "./context-env-metadata.util.ts";
import { readJsonFromFile } from "./read-json-from-file.util.ts";
import { getMinimumDependencyAgeArguments } from "./minimum-dependency-age.util.ts";

export interface IDownloadAndInstallContextByGitHubOptions {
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

export interface IDownloadAndInstallContextByGitHubResponse {
  /**
   * `true` when the installed context contains TypeScript tools.
   */
  hasTypeScriptScripts: boolean;
  /**
   * Variables declared by the context, used to write its env section.
   */
  envMetadata?: IContextEnvMetadata;
}

function copyDir(src: string, dest: string) {
  Deno.mkdirSync(dest, { recursive: true });

  for (const entry of Deno.readDirSync(src)) {
    const srcPath = `${src}/${entry.name}`;
    const destPath = `${dest}/${entry.name}`;

    if (entry.isDirectory) {
      copyDir(srcPath, destPath);
    } else {
      Deno.copyFileSync(srcPath, destPath);
    }
  }
}

function findContextRoot(downloadDir: string): string | null {
  const directContextJsonPath = `${downloadDir}/context.json`;

  if (exists(directContextJsonPath)) {
    return downloadDir;
  }

  const nestedContextDir = `${downloadDir}/context`;
  const nestedContextJsonPath = `${nestedContextDir}/context.json`;

  if (exists(nestedContextJsonPath)) {
    return nestedContextDir;
  }

  return null;
}

function removeDirectory(path: string) {
  try {
    Deno.removeSync(path, { recursive: true });
  } catch {
    // The temporary directory may have been removed already.
  }
}

export async function downloadAndInstallContextByGitHub(
  source: string,
  options: IDownloadAndInstallContextByGitHubOptions,
): Promise<IDownloadAndInstallContextByGitHubResponse> {
  const { configPath, contextModulesPath, force } = options;
  const config = options.config ?? loadConfigFile(configPath);

  const logMessage = (...args: unknown[]) => {
    if (options?.silent) return;
    console.log(...args);
  };

  const githubUri = toGithubUri(source);
  const downloadDir = Deno.makeTempDirSync({
    prefix: "mcpbay-github-context-",
  });
  let context: MCPContext | null = null;

  logMessage(`Downloading context from ${githubUri}...`);

  try {
    context = await loadContextFromGitHub(
      {
        source: githubUri,
        destinyDir: downloadDir,
        options: {
          importsCwd: Deno.cwd(),
          projectCwd: Deno.cwd(),
          permissions: {
            allowedReadDirs: [],
            allowedWriteDirs: [],
            allowNetDomains: [],
            allowedPackages: [],
            allowedExecutables: [],
            allowedEnvironments: [],
          },
          extraArguments: getMinimumDependencyAgeArguments(options.minDepAge),
          timeout: 30000,
        },
      } satisfies ILoadContextFromGitHubArguments,
    );

    const contextRoot = findContextRoot(downloadDir);

    if (!contextRoot) {
      throw new Error(
        "Downloaded context does not contain a `context.json` file. Make sure the repository root (or its `context/` directory) is a valid MCPBay context.",
      );
    }

    const contextJsonPath = `${contextRoot}/context.json`;
    const contextJson = readJsonFromFile<
      IContextConfig & Partial<IContextJsonWithVariables>
    >(contextJsonPath);
    const slug = contextJson.name;
    const version = contextJson.version || "1.0.0";

    if (!slug) {
      throw new Error("The context.json must have a valid `name` field.");
    }

    const envMetadata = createContextEnvMetadata({
      slug,
      version,
      description: contextJson.description,
      variables: contextJson.variables,
      allowedEnvironments: contextJson.deno?.permissions?.allowedEnvironments,
    });

    if (config.imports[slug] && !force) {
      logMessage(`Context "${slug}" already exists.`);
      logMessage(`Use \`--force\` to force the context installation.`);

      return { hasTypeScriptScripts: context.tools.length > 0, envMetadata };
    }

    const contextFolderPath = `${contextModulesPath}/${slug}/${version}`;

    if (!exists(contextModulesPath, true)) {
      Deno.mkdirSync(contextModulesPath, { recursive: true });
    }

    if (exists(contextFolderPath, true)) {
      if (!force) {
        logMessage(`Context "${slug}" version ${version} already exists.`);
        logMessage(`Use \`--force\` to force the context installation.`);

        return { hasTypeScriptScripts: context.tools.length > 0, envMetadata };
      }

      Deno.removeSync(contextFolderPath, { recursive: true });
    }

    Deno.mkdirSync(contextFolderPath, { recursive: true });

    copyDir(contextRoot, contextFolderPath);

    config.imports[slug] = { version, ref: githubUri, type: "remote" };
    saveConfiFile(config, configPath);

    logMessage(
      `Context "${slug}" (${version}) added successfully from ${githubUri}.`,
    );

    if (context.tools.length > 0) {
      logMessage(`Context "${slug}" provides ${context.tools.length} tool(s).`);
    }

    if (context.resources.length > 0) {
      logMessage(
        `Context "${slug}" provides ${context.resources.length} resource(s).`,
      );
    }

    if (context.agents) {
      const agentsMdPath = getAgentsMdPath();
      const mdManager = new MdManager(agentsMdPath);
      const contextVersionPromptTitle = `MCPBay - \`${slug}\` prompt`;

      logMessage(`AGENTS.md content detected for context '${slug}'.`);
      logMessage(`Injecting '${slug}' content into 'AGENTS.md' file.`);

      mdManager.creteIfNotExists().updateOrCreateSection(
        contextVersionPromptTitle,
        context.agents,
        {
          onCreated: () => logMessage(`Section added to 'AGENTS.md' file.`),
          onSameContent: () =>
            logMessage(
              `Section in 'AGENTS.md' already contains the required content.`,
            ),
          onUpdated: () => logMessage(`Section in 'AGENTS.md' updated.`),
        },
      );
    }

    const hasTypeScriptScripts = context.tools.length > 0;

    return { hasTypeScriptScripts, envMetadata };
  } finally {
    if (context) {
      context.dispose();
    } else {
      removeDirectory(downloadDir);
    }
  }
}

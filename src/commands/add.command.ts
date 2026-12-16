import { loadConfigFile } from "../utils/load-config-file.util.ts";
import { applyContextEnvMetadata } from "../utils/apply-context-env-metadata.util.ts";
import { downloadAndInstallContextBySlug } from "../utils/download-and-install-context-by-slug.util.ts";
import { downloadAndInstallContextByGitHub } from "../utils/download-and-install-context-by-github.util.ts";
import { installContextFromDisk } from "../utils/install-context-from-disk.util.ts";
import { isGitHubUrl } from "../utils/parse-github-source.util.ts";
import { exists } from "../utils/exists.util.ts";
import { getDirname } from "../utils/get-dirname.util.ts";
import { parseEnvValuesOption } from "../utils/parse-env-values-option.util.ts";
import { UniversalAppChecker } from "../classes/universal-app-checker.class.ts";
import { getForEveryOS } from "../utils/get-for-every-os.util.ts";
import type { IContextEnvMetadata } from "../types/context-env-metadata.type.ts";

export async function addCommand(
  source: string,
  options: Record<string, unknown>,
) {
  const {
    config: configPathOption,
    silent,
    force,
    envValues,
    minimumDependencyAge,
  } = options;
  const configPath = configPathOption as string;
  const isSilent = Boolean(silent);
  const shouldForce = Boolean(force);
  const minDepAge = minimumDependencyAge as string | undefined;
  const parsedEnvValues = parseEnvValuesOption(envValues as string | undefined);
  const config = loadConfigFile(configPath, { create: true });
  const cwd = getDirname(configPath);
  const contextModulesPath = `${cwd}/context_modules`;

  let hasTypeScriptScripts: boolean;
  let envMetadata: IContextEnvMetadata | undefined;

  if (isGitHubUrl(source)) {
    const result = await downloadAndInstallContextByGitHub(
      source,
      {
        config,
        configPath,
        silent: isSilent,
        contextModulesPath,
        force: shouldForce,
        minDepAge,
      },
    );

    hasTypeScriptScripts = result.hasTypeScriptScripts;
    envMetadata = result.envMetadata;
  } else if (exists(`${source}/context.json`)) {
    const result = await installContextFromDisk(
      source,
      {
        config,
        configPath,
        silent: isSilent,
        contextModulesPath,
        force: shouldForce,
        minDepAge,
      },
    );

    hasTypeScriptScripts = result.hasTypeScriptScripts;
    envMetadata = result.envMetadata;
  } else {
    const result = await downloadAndInstallContextBySlug(
      source,
      {
        config,
        configPath,
        silent: isSilent,
        contextModulesPath,
        force: shouldForce,
        minDepAge,
      },
    );

    hasTypeScriptScripts = result.hasTypeScriptScripts;
    envMetadata = result.envMetadata;
  }

  if (envMetadata) {
    applyContextEnvMetadata(envMetadata, {
      configPath,
      cwd,
      envValues: parsedEnvValues,
    });
  }

  if (hasTypeScriptScripts) {
    const appChecker = new UniversalAppChecker();
    const denoAppInfo = await appChecker.checkApp("deno");

    if (!denoAppInfo.exists) {
      const linuxDenoInstallCmd =
        "curl -fsSL https://deno.land/install.sh | sh";
      const denoInstallationLink = getForEveryOS({
        windows: "irm https://deno.land/install.ps1 | iex",
        darwin: linuxDenoInstallCmd,
        linux: linuxDenoInstallCmd,
        unknown: linuxDenoInstallCmd,
      });

      console.log(`TypeScript scripts detected for this context!`);
      console.log(
        `To run some of the tools you need the Deno JavaScript/TypeScript runtime installed in your system.`,
      );
      console.log(`Please install it before trying to use the context tools:`);
      console.log(`  ${denoInstallationLink}`);
      console.log(`Official website: https://deno.com/`);
    }
  }
}

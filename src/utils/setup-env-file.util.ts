import { CONFIG_FILE_PATH } from "../constants/config-file-path.constant.ts";
import { EnvFileGitignoreStatus } from "../enums/env-file-gitignore-status.enum.ts";
import { addEnvFileToGitignore } from "./add-env-file-to-gitignore.util.ts";
import { createEnvFile } from "./create-env-file.util.ts";
import { ensureEnvFileInConfig } from "./ensure-env-file-in-config.util.ts";
import { resolvePath } from "./resolve-path.util.ts";
import { showEnvFileDeploymentWarning } from "./show-env-file-deployment-warning.util.ts";

export interface ISetupEnvFileOptions {
  /**
   * Explicit env file path. Defaults to the path configured in `mcp-config.json`.
   */
  envFilePath: string;
  /**
   * Path of the config file to patch. Defaults to the standard config path.
   */
  configPath: string;
  /**
   * Base directory used to resolve relative paths. Defaults to the process
   * working directory.
   */
  cwd: string;
}

export function setupEnvFile(options?: Partial<ISetupEnvFileOptions>) {
  const {
    envFilePath,
    configPath = CONFIG_FILE_PATH,
    cwd = Deno.cwd(),
  } = options ?? {};
  const configuredEnvFilePath = ensureEnvFileInConfig(configPath);
  const envFilePathToCreate = envFilePath ?? configuredEnvFilePath;
  const absoluteEnvFilePath = resolvePath(envFilePathToCreate, cwd);
  const isEnvFileCreated = createEnvFile(absoluteEnvFilePath);
  const gitignoreResult = addEnvFileToGitignore(absoluteEnvFilePath, cwd);

  if (isEnvFileCreated) {
    console.log(`Created \`${envFilePathToCreate}\` environment file.`);
  } else {
    console.log(`Environment file \`${envFilePathToCreate}\` already exists.`);
  }

  console.log(
    `\`${configPath}\` will load environment variables from \`${configuredEnvFilePath}\`.`,
  );

  switch (gitignoreResult.status) {
    case EnvFileGitignoreStatus.ADDED:
      console.log(`Added \`${gitignoreResult.entry}\` to \`.gitignore\`.`);
      break;
    case EnvFileGitignoreStatus.ALREADY_IGNORED:
      console.log(
        `\`${gitignoreResult.entry}\` is already listed in \`.gitignore\`.`,
      );
      break;
    default:
      console.log(
        "No active Git repository detected; keep the environment file out of version control.",
      );
  }

  showEnvFileDeploymentWarning(envFilePathToCreate);
}

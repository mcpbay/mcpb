import { ContextEnvSectionStatus } from "../enums/context-env-section-status.enum.ts";
import { EnvFileGitignoreStatus } from "../enums/env-file-gitignore-status.enum.ts";
import type { IContextEnvMetadata } from "../types/context-env-metadata.type.ts";
import { addEnvFileToGitignore } from "./add-env-file-to-gitignore.util.ts";
import { normalizeContextEnvVariables } from "./context-env-section.util.ts";
import { createEnvFile } from "./create-env-file.util.ts";
import { ensureEnvFileInConfig } from "./ensure-env-file-in-config.util.ts";
import { resolvePath } from "./resolve-path.util.ts";
import { upsertContextEnvSection } from "./upsert-context-env-section.util.ts";

export interface IApplyContextEnvMetadataOptions {
  /**
   * Path of the `mcp-config.json` file that owns the env file setting.
   */
  configPath: string;
  /**
   * Base directory used to resolve relative paths. Defaults to the process
   * working directory.
   */
  cwd?: string;
  /**
   * Optional explicit env file path. Used by tests to avoid touching the real
   * config file. When omitted, the path is read from (or added to) the config.
   */
  envFilePath?: string;
  /**
   * Values supplied through `--env-values`, keyed by variable name. They
   * override existing values and defaults for the context section.
   */
  envValues?: Map<string, string>;
}

export interface IApplyContextEnvMetadataResult {
  /**
   * Outcome of the env section upsert.
   */
  status: ContextEnvSectionStatus;
  /**
   * Resolved path of the env file, when one was resolved.
   */
  envFilePath?: string;
  /**
   * `true` when the env file did not exist and was created.
   */
  envFileCreated?: boolean;
  /**
   * Result of trying to add the env file to `.gitignore`.
   */
  gitignoreStatus?: EnvFileGitignoreStatus;
}

export function applyContextEnvMetadata(
  metadata: IContextEnvMetadata,
  options: IApplyContextEnvMetadataOptions,
): IApplyContextEnvMetadataResult {
  const { cwd: optionsCwd, envFilePath, configPath, envValues } = options;
  const variables = normalizeContextEnvVariables(metadata.variables);
  const providedEnvValues = envValues ?? new Map<string, string>();
  const hasDeclaredVariables = variables.length > 0;
  const hasEnvValues = providedEnvValues.size > 0;
  const hasSectionContent = hasDeclaredVariables || hasEnvValues;

  if (!hasSectionContent) {
    return { status: ContextEnvSectionStatus.NO_VARIABLES };
  }

  const cwd = optionsCwd ?? Deno.cwd();
  const configuredEnvFilePath = envFilePath ??
    ensureEnvFileInConfig(configPath);
  const absoluteEnvFilePath = resolvePath(configuredEnvFilePath, cwd);
  const isEnvFileCreated = createEnvFile(absoluteEnvFilePath);
  const gitignoreResult = addEnvFileToGitignore(absoluteEnvFilePath, cwd);
  const result = upsertContextEnvSection(
    absoluteEnvFilePath,
    { ...metadata, variables },
    providedEnvValues,
  );

  if (isEnvFileCreated) {
    console.log(`Created \`${configuredEnvFilePath}\` environment file.`);
  }

  if (gitignoreResult.status === EnvFileGitignoreStatus.ADDED) {
    console.log(
      `Added \`${gitignoreResult.entry}\` to \`.gitignore\`.`,
    );
  }

  switch (result.status) {
    case ContextEnvSectionStatus.ADDED:
      console.log(
        `Added environment variables for "${metadata.slug}" to \`${configuredEnvFilePath}\`.`,
      );
      break;
    case ContextEnvSectionStatus.UPDATED:
      console.log(
        `Updated environment variables for "${metadata.slug}" in \`${configuredEnvFilePath}\`.`,
      );
      break;
    case ContextEnvSectionStatus.REACTIVATED:
      console.log(
        `Restored environment variables for "${metadata.slug}" in \`${configuredEnvFilePath}\`.`,
      );
      break;
  }

  return {
    status: result.status,
    envFilePath: absoluteEnvFilePath,
    envFileCreated: isEnvFileCreated,
    gitignoreStatus: gitignoreResult.status,
  };
}

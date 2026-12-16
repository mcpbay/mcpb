import { dirname, join, relative, resolve, SEPARATOR_PATTERN } from "@std/path";
import { ENV_FILE_PATH } from "../constants/env-file-path.constant.ts";
import { EnvFileGitignoreStatus } from "../enums/env-file-gitignore-status.enum.ts";
import { exists } from "./exists.util.ts";
import { getBasename } from "./get-basename.util.ts";
import { resolvePath } from "./resolve-path.util.ts";

const GIT_DIRECTORY_NAME = ".git";
const GITIGNORE_FILE_NAME = ".gitignore";

export interface IAddEnvFileToGitignoreResult {
  /**
   * Outcome of the gitignore update.
   */
  status: EnvFileGitignoreStatus;
  /**
   * Absolute path of the `.gitignore` file, when a Git repository was found.
   */
  gitignorePath?: string;
  /**
   * Entry added to or found in `.gitignore`.
   */
  entry?: string;
}

function findGitRootDirectoryPath(startPath: string) {
  let currentPath = resolve(startPath);

  while (true) {
    const gitMarkerPath = join(currentPath, GIT_DIRECTORY_NAME);
    const hasGitMarker = exists(gitMarkerPath, true) || exists(gitMarkerPath);

    if (hasGitMarker) {
      return currentPath;
    }

    const parentPath = dirname(currentPath);
    const isFilesystemRoot = parentPath === currentPath;

    if (isFilesystemRoot) {
      return null;
    }

    currentPath = parentPath;
  }
}

function getGitignoreEntry(
  gitRootDirectoryPath: string,
  absoluteEnvFilePath: string,
) {
  const relativeEnvFilePath = relative(
    gitRootDirectoryPath,
    absoluteEnvFilePath,
  );
  const isEnvFileOutsideRepository = relativeEnvFilePath.startsWith("..");
  const entryPath = isEnvFileOutsideRepository
    ? getBasename(absoluteEnvFilePath)
    : relativeEnvFilePath;

  return entryPath.split(SEPARATOR_PATTERN).join("/");
}

export function addEnvFileToGitignore(
  envFilePath = ENV_FILE_PATH,
  cwd = Deno.cwd(),
): IAddEnvFileToGitignoreResult {
  const gitRootDirectoryPath = findGitRootDirectoryPath(cwd);

  if (!gitRootDirectoryPath) {
    return { status: EnvFileGitignoreStatus.NO_GIT_REPOSITORY };
  }

  const absoluteEnvFilePath = resolvePath(envFilePath, cwd);
  const entry = getGitignoreEntry(gitRootDirectoryPath, absoluteEnvFilePath);
  const gitignorePath = join(gitRootDirectoryPath, GITIGNORE_FILE_NAME);
  const hasGitignoreFile = exists(gitignorePath);
  const gitignoreContent = hasGitignoreFile
    ? Deno.readTextFileSync(gitignorePath)
    : "";
  const gitignoreLines = gitignoreContent.split(/\r?\n/).map((line) =>
    line.trim()
  );
  const envFileName = getBasename(entry);
  const isAlreadyIgnored = gitignoreLines.some((line) => {
    const normalizedLine = line.replace(/^\//, "").replace(/\/$/, "");

    return normalizedLine === entry || normalizedLine === envFileName;
  });

  if (isAlreadyIgnored) {
    return {
      status: EnvFileGitignoreStatus.ALREADY_IGNORED,
      gitignorePath,
      entry,
    };
  }

  const isGitignoreEmpty = gitignoreContent.length === 0;
  const separator = isGitignoreEmpty || gitignoreContent.endsWith("\n")
    ? ""
    : "\n";
  const updatedContent = `${gitignoreContent}${separator}${entry}\n`;

  Deno.writeTextFileSync(gitignorePath, updatedContent, { create: true });

  return { status: EnvFileGitignoreStatus.ADDED, gitignorePath, entry };
}

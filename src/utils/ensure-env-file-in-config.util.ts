import type { IMcpPackage } from "../interfaces/mcp-package.interface.ts";
import { CONFIG_FILE_PATH } from "../constants/config-file-path.constant.ts";
import { ENV_FILE_PATH } from "../constants/env-file-path.constant.ts";
import { exists } from "./exists.util.ts";
import { readJsonFromFile } from "./read-json-from-file.util.ts";
import { writeJsonToFile } from "./write-json-to-file.util.ts";

export function ensureEnvFileInConfig(configPath = CONFIG_FILE_PATH) {
  if (!exists(configPath)) {
    const newConfig = {
      imports: {},
      envFile: ENV_FILE_PATH,
    } satisfies IMcpPackage;

    writeJsonToFile(configPath, newConfig);

    return ENV_FILE_PATH;
  }

  const config = readJsonFromFile<IMcpPackage>(configPath);
  const hasConfiguredEnvFile = typeof config.envFile === "string" &&
    config.envFile.trim().length > 0;

  if (hasConfiguredEnvFile) {
    return config.envFile as string;
  }

  config.envFile = ENV_FILE_PATH;
  writeJsonToFile(configPath, config);

  return ENV_FILE_PATH;
}

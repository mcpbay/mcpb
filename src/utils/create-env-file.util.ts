import { dirname } from "@std/path";
import { ENV_FILE_PATH } from "../constants/env-file-path.constant.ts";
import { exists } from "./exists.util.ts";
import { resolvePath } from "./resolve-path.util.ts";

const DEFAULT_ENV_FILE_CONTENT = [
  "API_HOST=https://papi.mcpbay.io",
  "MCPBAY_API_KEY=",
  "",
].join("\n");

export function createEnvFile(envFilePath = ENV_FILE_PATH) {
  if (exists(envFilePath)) {
    return false;
  }

  const resolvedPath = resolvePath(envFilePath);

  Deno.mkdirSync(dirname(resolvedPath), { recursive: true });
  Deno.writeTextFileSync(resolvedPath, DEFAULT_ENV_FILE_CONTENT, {
    create: true,
  });

  return true;
}

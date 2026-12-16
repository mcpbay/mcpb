import { dirname } from "@std/path";
import { exists } from "./exists.util.ts";
import { resolvePath } from "./resolve-path.util.ts";

export interface IEnvFileContent {
  /**
   * Lines of the file without the trailing line break.
   */
  lines: string[];
  /**
   * Detected line ending (`\n` or `\r\n`).
   */
  eol: string;
}

export function readEnvFileLines(path: string): IEnvFileContent {
  if (!exists(path)) {
    return { lines: [], eol: "\n" };
  }

  const content = Deno.readTextFileSync(resolvePath(path));
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);

  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }

  return { lines, eol };
}

export function writeEnvFileLines(
  path: string,
  lines: string[],
  eol = "\n",
) {
  const resolvedPath = resolvePath(path);

  Deno.mkdirSync(dirname(resolvedPath), { recursive: true });
  Deno.writeTextFileSync(
    resolvedPath,
    lines.length > 0 ? `${lines.join(eol)}${eol}` : "",
    { create: true },
  );
}

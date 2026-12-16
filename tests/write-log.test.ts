import { assertEquals, assertStringIncludes } from "@std/assert";
import { join } from "@std/path";

const writeLogUrl = new URL("../src/utils/write-log.util.ts", import.meta.url)
  .href;

async function runWriteLog(
  env: Record<string, string>,
): Promise<Deno.CommandOutput> {
  const code = `import { writeLog } from ${
    JSON.stringify(writeLogUrl)
  }; writeLog("hello");`;

  return new Deno.Command(Deno.execPath(), {
    args: ["eval", code],
    env: { ...Deno.env.toObject(), ...env },
    stdout: "piped",
    stderr: "piped",
  }).output();
}

Deno.test("writeLog writes to a YYYYMMDD.log file", async () => {
  const dir = await Deno.makeTempDir({ prefix: "mcpb-log-test-" });

  try {
    const output = await runWriteLog({
      ENABLE_LOGS: "1",
      LOGS_FOLDER_PATH: dir,
    });

    assertEquals(
      output.success,
      true,
      new TextDecoder().decode(output.stderr),
    );

    const now = new Date();
    const expectedName = `${now.getFullYear()}${
      String(now.getMonth() + 1).padStart(2, "0")
    }${String(now.getDate()).padStart(2, "0")}.log`;
    const content = await Deno.readTextFile(join(dir, expectedName));

    assertStringIncludes(content, "(debug) hello");
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("writeLog does not throw when the log path is invalid", async () => {
  const filePath = await Deno.makeTempFile({ prefix: "mcpb-log-file-" });

  try {
    const output = await runWriteLog({
      ENABLE_LOGS: "1",
      LOGS_FOLDER_PATH: filePath,
    });

    assertEquals(output.success, true);
    assertStringIncludes(
      new TextDecoder().decode(output.stderr),
      "Failed to write log",
    );
  } finally {
    await Deno.remove(filePath);
  }
});

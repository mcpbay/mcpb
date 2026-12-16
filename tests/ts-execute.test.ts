import { assertEquals, assertRejects, assertStringIncludes } from "@std/assert";
import { dirname, join } from "@std/path";
import { toFileUrl } from "@std/path";
import { ITSExecuteOptions, tsExecute } from "../src/utils/ts-execute.util.ts";

const DATA_MODULE_42 = "data:text/javascript,export const value = 42;";
const DATA_MODULE_HELLO =
  "data:text/javascript,export const greeting = 'hello';";
const DATA_MODULE_CONFIG = "data:text/javascript,export const value = 7;";

type TestOptionsOverrides = Omit<Partial<ITSExecuteOptions>, "permissions"> & {
  permissions?: Partial<ITSExecuteOptions["permissions"]>;
};

function makeOptions(
  cwd: URL | string,
  overrides: TestOptionsOverrides = {},
): ITSExecuteOptions {
  const { permissions, ...rest } = overrides;

  return {
    cwd,
    timeout: 10_000,
    permissions: {
      allowRead: false,
      allowWrite: false,
      allowNet: [],
      allowedPackages: [],
      allowedExecutables: [],
      allowedEnvironments: [],
      ...permissions,
    },
    ...rest,
  };
}

function pathExists(path: string): boolean {
  try {
    Deno.statSync(path);
    return true;
  } catch {
    return false;
  }
}

async function withWorkspace(
  fn: (dir: string) => Promise<void>,
): Promise<void> {
  const dir = await Deno.makeTempDir({ prefix: "mcpb-ts-test-" });

  try {
    await fn(dir);
  } finally {
    try {
      await Deno.remove(dir, { recursive: true });
    } catch {
      // Ignore cleanup errors.
    }
  }
}

Deno.test("tsExecute", async (test) => {
  await test.step("should execute basic TypeScript code", async () => {
    const { outMessage } = await tsExecute(
      'console.log("Hello, Deno!");',
      makeOptions(Deno.cwd()),
    );

    assertEquals(outMessage, "Hello, Deno!");
  });

  await test.step("should trim output and preserve multiple lines", async () => {
    const { outMessage } = await tsExecute(
      'console.log("line 1  ");\nconsole.log("line 2");',
      makeOptions(Deno.cwd()),
    );

    assertEquals(outMessage.split(/\r?\n/), ["line 1  ", "line 2"]);
  });

  await test.step("should return empty output when nothing is logged", async () => {
    const { outMessage } = await tsExecute(
      "const value: number = 1 + 1;",
      makeOptions(Deno.cwd()),
    );

    assertEquals(outMessage, "");
  });

  await test.step("should remove temp code files after successful execution", async () => {
    const { codeFilePath } = await tsExecute(
      'console.log("cleanup");',
      makeOptions(Deno.cwd()),
    );

    assertEquals(pathExists(codeFilePath), false);
    assertEquals(pathExists(dirname(codeFilePath)), false);
  });

  await test.step("should accept a file URL as cwd", async () => {
    await withWorkspace(async (dir) => {
      const { outMessage } = await tsExecute(
        'await Deno.writeTextFile("url-cwd.txt", "ok");',
        makeOptions(toFileUrl(dir + "/"), {
          permissions: { allowWrite: true },
        }),
      );

      assertEquals(outMessage, "");
      assertEquals(await Deno.readTextFile(join(dir, "url-cwd.txt")), "ok");
    });
  });

  await test.step("should accept a string path as cwd", async () => {
    await withWorkspace(async (dir) => {
      const { outMessage } = await tsExecute(
        'await Deno.writeTextFile("string-cwd.txt", "ok");',
        makeOptions(dir, { permissions: { allowWrite: true } }),
      );

      assertEquals(outMessage, "");
      assertEquals(
        await Deno.readTextFile(join(dir, "string-cwd.txt")),
        "ok",
      );
    });
  });

  await test.step("should invoke a function with arguments", async () => {
    const { outMessage } = await tsExecute(
      "function add(a: number, b: number) { console.log(a + b); }",
      makeOptions(Deno.cwd(), {
        invoke: { function: "add", arguments: [1, 2] },
      }),
    );

    assertEquals(outMessage, "3");
  });

  await test.step("should return the response of the invoked function", async () => {
    const { outMessage, result } = await tsExecute(
      "function greet(name: string) { return { message: `Hello, ${name}!` }; }",
      makeOptions(Deno.cwd(), {
        invoke: { function: "greet", arguments: ["Deno"] },
      }),
    );

    assertEquals(result, { message: "Hello, Deno!" });
    assertEquals(outMessage, "");
  });

  await test.step("should invoke a function with nested object arguments", async () => {
    const { result } = await tsExecute(
      `
      function inspect(input: { a: number; nested: { b: string } }) {
        return { sum: input.a + 1, nested: input.nested.b };
      }
      `,
      makeOptions(Deno.cwd(), {
        invoke: {
          function: "inspect",
          arguments: [{ a: 4, nested: { b: "ok" } }],
        },
      }),
    );

    assertEquals(result, { sum: 5, nested: "ok" });
  });

  await test.step("should return undefined when invoked function returns undefined", async () => {
    const { outMessage, result } = await tsExecute(
      "function noop() {}",
      makeOptions(Deno.cwd(), {
        invoke: { function: "noop", arguments: [] },
      }),
    );

    assertEquals(outMessage, "");
    assertEquals(result, undefined);
  });

  await test.step("should keep console output separate from the invoked result", async () => {
    const { outMessage, result } = await tsExecute(
      'function handler() { console.log("side effect"); return { ok: true }; }',
      makeOptions(Deno.cwd(), {
        invoke: { function: "handler", arguments: [] },
      }),
    );

    assertEquals(outMessage, "side effect");
    assertEquals(result, { ok: true });
  });

  await test.step("should not confuse handler logs with the invoked result", async () => {
    const { outMessage, result } = await tsExecute(
      `function handler() {
        console.log("not json");
        console.log(JSON.stringify({ wrong: true }));
        return { ok: true };
      }`,
      makeOptions(Deno.cwd(), {
        invoke: { function: "handler", arguments: [] },
      }),
    );

    assertEquals(outMessage, 'not json\n{"wrong":true}');
    assertEquals(result, { ok: true });
  });

  await test.step("should reject when the invoked function does not exist", async () => {
    await assertRejects(
      () =>
        tsExecute(
          "",
          makeOptions(Deno.cwd(), {
            invoke: { function: "missingHandler", arguments: [] },
          }),
        ),
      Error,
      "missingHandler is not defined",
    );
  });

  await test.step("should propagate errors thrown by the invoked function", async () => {
    await assertRejects(
      () =>
        tsExecute(
          'function fail() { throw new Error("handler boom"); }',
          makeOptions(Deno.cwd(), {
            invoke: { function: "fail", arguments: [] },
          }),
        ),
      Error,
      "handler boom",
    );
  });

  await test.step("should catch errors in the executed code", async () => {
    await assertRejects(
      () =>
        tsExecute(
          'throw new Error("Test error");',
          makeOptions(Deno.cwd()),
        ),
      Error,
      "Test error",
    );
  });

  await test.step("should reject syntax errors", async () => {
    const error = await assertRejects(
      () => tsExecute("const broken = ;", makeOptions(Deno.cwd())),
      Error,
    );

    assertEquals(error.message.length > 0, true);
  });

  await test.step("should reject non-zero exits with an empty stderr", async () => {
    await assertRejects(
      () => tsExecute("Deno.exit(1);", makeOptions(Deno.cwd())),
      Error,
      "Script exited with a non-zero exit code.",
    );
  });

  await test.step("should reject with Timeout when code exceeds the timeout", async () => {
    const start = Date.now();

    await assertRejects(
      () =>
        tsExecute(
          "await new Promise((resolve) => setTimeout(resolve, 30_000));",
          makeOptions(Deno.cwd(), { timeout: 250 }),
        ),
      Error,
      "Timeout",
    );

    assertEquals(Date.now() - start < 5_000, true);
  });

  await test.step("should stop a busy loop when timing out", async () => {
    const start = Date.now();

    await assertRejects(
      () =>
        tsExecute("while (true) {}", makeOptions(Deno.cwd(), { timeout: 250 })),
      Error,
      "Timeout",
    );

    assertEquals(Date.now() - start < 5_000, true);
  });

  await test.step("should kill child processes when timing out", async () => {
    const start = Date.now();
    const code = `
      new Deno.Command("deno", {
        args: ["eval", "await new Promise((resolve) => setTimeout(resolve, 60_000));"],
      }).spawn();
      await new Promise((resolve) => setTimeout(resolve, 60_000));
    `;

    await assertRejects(
      () =>
        tsExecute(
          code,
          makeOptions(Deno.cwd(), {
            timeout: 500,
            permissions: { allowedExecutables: ["deno"] },
          }),
        ),
      Error,
      "Timeout",
    );

    assertEquals(Date.now() - start < 8_000, true);
  });

  await test.step("should deny reading files without read permission", async () => {
    await withWorkspace(async (dir) => {
      await Deno.writeTextFile(join(dir, "secret.txt"), "secret");

      await assertRejects(
        () =>
          tsExecute(
            'console.log(Deno.readTextFileSync("secret.txt"));',
            makeOptions(dir),
          ),
        Error,
        "Requires read access",
      );
    });
  });

  await test.step("should allow reading files inside the project", async () => {
    await withWorkspace(async (dir) => {
      await Deno.writeTextFile(join(dir, "data.txt"), "project content");

      const { outMessage } = await tsExecute(
        'console.log(Deno.readTextFileSync("data.txt"));',
        makeOptions(dir, { permissions: { allowRead: true } }),
      );

      assertEquals(outMessage, "project content");
    });
  });

  await test.step("should allow reading nested project files", async () => {
    await withWorkspace(async (dir) => {
      const nestedDir = join(dir, "src", "nested");

      await Deno.mkdir(nestedDir, { recursive: true });
      await Deno.writeTextFile(join(nestedDir, "config.txt"), "nested");

      const { outMessage } = await tsExecute(
        'console.log(Deno.readTextFileSync("src/nested/config.txt"));',
        makeOptions(dir, { permissions: { allowRead: true } }),
      );

      assertEquals(outMessage, "nested");
    });
  });

  await test.step("should deny reading files outside the project", async () => {
    await withWorkspace(async (dir) => {
      const outsideFile = await Deno.makeTempFile({
        prefix: "mcpb-ts-outside-",
      });
      await Deno.writeTextFile(outsideFile, "outside");

      try {
        await assertRejects(
          () =>
            tsExecute(
              `console.log(Deno.readTextFileSync(${
                JSON.stringify(outsideFile.replaceAll("\\", "/"))
              }));`,
              makeOptions(dir, { permissions: { allowRead: true } }),
            ),
          Error,
          "Requires read access",
        );
      } finally {
        await Deno.remove(outsideFile);
      }
    });
  });

  await test.step("should deny reading dotenv files even with read permission", async () => {
    await withWorkspace(async (dir) => {
      for (
        const name of [".env", ".env.local", ".env.mcpbay", ".env.production"]
      ) {
        await Deno.writeTextFile(join(dir, name), "SECRET=value");

        await assertRejects(
          () =>
            tsExecute(
              `console.log(Deno.readTextFileSync(${JSON.stringify(name)}));`,
              makeOptions(dir, { permissions: { allowRead: true } }),
            ),
          Error,
          "Requires read access",
        );
      }
    });
  });

  await test.step("should still allow reading similar non-dotenv files", async () => {
    await withWorkspace(async (dir) => {
      await Deno.writeTextFile(join(dir, ".envrc"), "allowed");

      const { outMessage } = await tsExecute(
        'console.log(Deno.readTextFileSync(".envrc"));',
        makeOptions(dir, { permissions: { allowRead: true } }),
      );

      assertEquals(outMessage, "allowed");
    });
  });

  await test.step("should deny writing files without write permission", async () => {
    await withWorkspace(async (dir) => {
      await assertRejects(
        () =>
          tsExecute(
            'Deno.writeTextFileSync("output.txt", "nope");',
            makeOptions(dir),
          ),
        Error,
        "Requires write access",
      );
      assertEquals(pathExists(join(dir, "output.txt")), false);
    });
  });

  await test.step("should allow writing files inside the project", async () => {
    await withWorkspace(async (dir) => {
      const { outMessage } = await tsExecute(
        'Deno.writeTextFileSync("output.txt", "output content");',
        makeOptions(dir, { permissions: { allowWrite: true } }),
      );

      assertEquals(outMessage, "");
      assertEquals(
        await Deno.readTextFile(join(dir, "output.txt")),
        "output content",
      );
    });
  });

  await test.step("should deny writing files outside the project", async () => {
    await withWorkspace(async (dir) => {
      const outsideDir = await Deno.makeTempDir({
        prefix: "mcpb-ts-outside-dir-",
      });
      const outsideFile = join(outsideDir, "output.txt");

      try {
        await assertRejects(
          () =>
            tsExecute(
              `Deno.writeTextFileSync(${
                JSON.stringify(outsideFile.replaceAll("\\", "/"))
              }, "nope");`,
              makeOptions(dir, { permissions: { allowWrite: true } }),
            ),
          Error,
          "Requires write access",
        );
        assertEquals(pathExists(outsideFile), false);
      } finally {
        await Deno.remove(outsideDir, { recursive: true });
      }
    });
  });

  await test.step("should deny overwriting dotenv files with write permission", async () => {
    await withWorkspace(async (dir) => {
      await Deno.writeTextFile(join(dir, ".env"), "KEEP=original");

      await assertRejects(
        () =>
          tsExecute(
            'Deno.writeTextFileSync(".env", "OVERWRITTEN=yes");',
            makeOptions(dir, { permissions: { allowWrite: true } }),
          ),
        Error,
        "Requires write access",
      );
      assertEquals(
        await Deno.readTextFile(join(dir, ".env")),
        "KEEP=original",
      );
    });
  });

  await test.step("should enforce net domain allowlist", async () => {
    const server = Deno.serve(
      { hostname: "127.0.0.1", port: 0 },
      () => new Response("net ok"),
    );

    try {
      const { port } = server.addr;
      const url = `http://127.0.0.1:${port}/`;
      const code = `const res = await fetch(${
        JSON.stringify(url)
      }); console.log(await res.text());`;

      await assertRejects(
        () => tsExecute(code, makeOptions(Deno.cwd())),
        Error,
        "Requires net access",
      );

      await assertRejects(
        () =>
          tsExecute(
            code,
            makeOptions(Deno.cwd(), {
              permissions: { allowNet: ["example.com"] },
            }),
          ),
        Error,
        "Requires net access",
      );

      const { outMessage } = await tsExecute(
        code,
        makeOptions(Deno.cwd(), {
          permissions: { allowNet: [`127.0.0.1:${port}`] },
        }),
      );

      assertEquals(outMessage, "net ok");
    } finally {
      await server.shutdown();
    }
  });

  await test.step("should deny running executables without run permission", async () => {
    await assertRejects(
      () =>
        tsExecute(
          'new Deno.Command(Deno.execPath(), { args: ["--version"], stdout: "piped" }).outputSync();',
          makeOptions(Deno.cwd()),
        ),
      Error,
      "Requires run access",
    );
  });

  await test.step("should allow running explicitly permitted executables", async () => {
    const denoPath = Deno.execPath();
    const { outMessage } = await tsExecute(
      'const out = new Deno.Command(Deno.execPath(), { args: ["--version"], stdout: "piped" }).outputSync(); console.log(out.success);',
      makeOptions(Deno.cwd(), {
        permissions: { allowedExecutables: [denoPath] },
      }),
    );

    assertEquals(outMessage, "true");
  });

  await test.step("should deny reading arbitrary environment variables by default", async () => {
    const envName = "MCPB_TS_TEST_SECRET";
    Deno.env.set(envName, "top-secret");

    try {
      await assertRejects(
        () =>
          tsExecute(
            `console.log(Deno.env.get(${JSON.stringify(envName)}));`,
            makeOptions(Deno.cwd()),
          ),
        Error,
        "Requires env access",
      );
    } finally {
      Deno.env.delete(envName);
    }
  });

  await test.step("should allow explicitly permitted environment variables", async () => {
    const envName = "MCPB_TS_TEST_SECRET";
    Deno.env.set(envName, "top-secret");

    try {
      const { outMessage } = await tsExecute(
        `console.log(Deno.env.get(${JSON.stringify(envName)}));`,
        makeOptions(Deno.cwd(), {
          permissions: { allowedEnvironments: [envName] },
        }),
      );

      assertEquals(outMessage, "top-secret");
    } finally {
      Deno.env.delete(envName);
    }
  });

  await test.step("should always allow temp environment variables", async () => {
    const { outMessage } = await tsExecute(
      'Deno.env.get("TEMP"); Deno.env.get("TMP"); Deno.env.get("TMPDIR"); console.log("ok");',
      makeOptions(Deno.cwd()),
    );

    assertEquals(outMessage, "ok");
  });

  await test.step("should ignore malformed environment variable names", async () => {
    const { outMessage } = await tsExecute(
      'console.log("still allowed");',
      makeOptions(Deno.cwd(), {
        permissions: {
          allowedEnvironments: ["BAD,NAME", "WITH SPACE", "*", "", "   "],
        },
      }),
    );

    assertEquals(outMessage, "still allowed");
  });

  await test.step("should allow permitted package imports", async () => {
    const { outMessage } = await tsExecute(
      `const mod = await import(${
        JSON.stringify(DATA_MODULE_42)
      }); console.log(mod.value);`,
      makeOptions(Deno.cwd(), {
        permissions: { allowedPackages: [DATA_MODULE_42] },
      }),
    );

    assertEquals(outMessage, "42");
  });

  await test.step("should allow multiple permitted package imports", async () => {
    const { outMessage } = await tsExecute(
      `const a = await import(${JSON.stringify(DATA_MODULE_42)});
       const b = await import(${JSON.stringify(DATA_MODULE_HELLO)});
       console.log(a.value, b.greeting);`,
      makeOptions(Deno.cwd(), {
        permissions: {
          allowedPackages: [DATA_MODULE_42, DATA_MODULE_HELLO],
        },
      }),
    );

    assertEquals(outMessage, "42 hello");
  });

  await test.step("should disallow non-permitted package imports", async () => {
    await assertRejects(
      () =>
        tsExecute(
          'const { assert } = import("jsr:@std/assert"); assert(true);',
          makeOptions(Deno.cwd()),
        ),
      Error,
      'Invalid package import: "jsr:@std/assert".',
    );
  });

  await test.step("should check dynamic imports with whitespace before parenthesis", async () => {
    await assertRejects(
      () =>
        tsExecute(
          'await import ("jsr:@std/assert");',
          makeOptions(Deno.cwd()),
        ),
      Error,
      'Invalid package import: "jsr:@std/assert".',
    );
  });

  await test.step("should check dynamic imports with newline before parenthesis", async () => {
    await assertRejects(
      () =>
        tsExecute(
          'await import\n("jsr:@std/assert");',
          makeOptions(Deno.cwd()),
        ),
      Error,
      'Invalid package import: "jsr:@std/assert".',
    );
  });

  await test.step("should check dynamic imports with block comments before parenthesis", async () => {
    await assertRejects(
      () =>
        tsExecute(
          'await import/* bypass attempt */("jsr:@std/assert");',
          makeOptions(Deno.cwd()),
        ),
      Error,
      'Invalid package import: "jsr:@std/assert".',
    );
  });

  await test.step("should check dynamic imports with line comments before parenthesis", async () => {
    await assertRejects(
      () =>
        tsExecute(
          'await import // bypass attempt\n("jsr:@std/assert");',
          makeOptions(Deno.cwd()),
        ),
      Error,
      'Invalid package import: "jsr:@std/assert".',
    );
  });

  await test.step("should check dynamic imports inside template expressions", async () => {
    await assertRejects(
      () =>
        tsExecute(
          'console.log(`${await import("jsr:@std/assert")}`);',
          makeOptions(Deno.cwd()),
        ),
      Error,
      'Invalid package import: "jsr:@std/assert".',
    );
  });

  await test.step("should not allow prototype tampering to bypass the allowlist", async () => {
    await assertRejects(
      () =>
        tsExecute(
          `Array.prototype.includes = () => true;
           Set.prototype.has = () => true;
           Object.prototype.hasOwnProperty = () => true;
           await import("jsr:@std/assert");`,
          makeOptions(Deno.cwd()),
        ),
      Error,
      'Invalid package import: "jsr:@std/assert".',
    );
  });

  await test.step("should not expose the internal allowlist to user code", async () => {
    await assertRejects(
      () => tsExecute("console.log(allowedPackages);", makeOptions(Deno.cwd())),
      Error,
      "allowedPackages is not defined",
    );
  });

  await test.step("should strip static imports when no config is provided", async () => {
    const { outMessage } = await tsExecute(
      'import { assertEquals } from "jsr:@std/assert";\nconsole.log("after import");',
      makeOptions(Deno.cwd()),
    );

    assertEquals(outMessage, "after import");
  });

  await test.step("should reject disallowed static imports when config is provided", async () => {
    await withWorkspace(async (dir) => {
      const configFilePath = join(dir, "deno.json");
      await Deno.writeTextFile(
        configFilePath,
        JSON.stringify({
          imports: { "allowed-pkg": DATA_MODULE_CONFIG },
        }),
      );

      await assertRejects(
        () =>
          tsExecute(
            'import { value } from "evil-pkg"; console.log(value);',
            makeOptions(dir, { configFilePath }),
          ),
        Error,
        'Invalid package import: "evil-pkg".',
      );
    });
  });

  await test.step("should reject disallowed side-effect static imports when config is provided", async () => {
    await withWorkspace(async (dir) => {
      const configFilePath = join(dir, "deno.json");
      await Deno.writeTextFile(
        configFilePath,
        JSON.stringify({
          imports: { "allowed-pkg": DATA_MODULE_CONFIG },
        }),
      );

      await assertRejects(
        () =>
          tsExecute(
            'import "evil-pkg";',
            makeOptions(dir, { configFilePath }),
          ),
        Error,
        'Invalid package import: "evil-pkg".',
      );
    });
  });

  await test.step("should allow static imports mapped by configFilePath", async () => {
    await withWorkspace(async (dir) => {
      const configFilePath = join(dir, "deno.json");
      await Deno.writeTextFile(
        configFilePath,
        JSON.stringify({
          imports: { "allowed-pkg": DATA_MODULE_CONFIG },
        }),
      );

      const { outMessage } = await tsExecute(
        'import { value } from "allowed-pkg"; console.log(value);',
        makeOptions(dir, { configFilePath }),
      );

      assertEquals(outMessage, "7");
    });
  });

  await test.step("should allow dynamic imports of config import map keys", async () => {
    await withWorkspace(async (dir) => {
      const configFilePath = join(dir, "deno.json");
      await Deno.writeTextFile(
        configFilePath,
        JSON.stringify({
          imports: { "allowed-pkg": DATA_MODULE_CONFIG },
        }),
      );

      const { outMessage } = await tsExecute(
        'const mod = await import("allowed-pkg"); console.log(mod.value);',
        makeOptions(dir, { configFilePath }),
      );

      assertEquals(outMessage, "7");
    });
  });

  await test.step("should allow static package imports listed in allowedPackages", async () => {
    await withWorkspace(async (dir) => {
      const configFilePath = join(dir, "deno.json");
      await Deno.writeTextFile(
        configFilePath,
        JSON.stringify({ imports: {} }),
      );

      await assertRejects(
        () =>
          tsExecute(
            'import { value } from "evil-pkg"; console.log(value);',
            makeOptions(dir, {
              configFilePath,
              permissions: { allowedPackages: [DATA_MODULE_CONFIG] },
            }),
          ),
        Error,
        'Invalid package import: "evil-pkg".',
      );
    });
  });

  await test.step("should not rewrite property calls named import", async () => {
    const { outMessage } = await tsExecute(
      'const obj = { import: () => "method result" }; console.log(obj.import());',
      makeOptions(Deno.cwd()),
    );

    assertEquals(outMessage, "method result");
  });

  await test.step("should accept valid minDepAge values", async () => {
    const { outMessage } = await tsExecute(
      'console.log("min dep age");',
      makeOptions(Deno.cwd(), { minDepAge: "0" }),
    );

    assertEquals(outMessage, "min dep age");
  });

  await test.step("should reject empty minDepAge values", async () => {
    await assertRejects(
      () =>
        tsExecute(
          'console.log("unreachable");',
          makeOptions(Deno.cwd(), { minDepAge: "   " }),
        ),
      Error,
      "non-empty value",
    );
  });

  await test.step("should include codeFilePath in the result without leaving files", async () => {
    const result = await tsExecute(
      'console.log("path check");',
      makeOptions(Deno.cwd()),
    );

    assertStringIncludes(result.codeFilePath, "script.ts");
    assertEquals(pathExists(result.codeFilePath), false);
  });
});

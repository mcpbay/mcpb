import { assertEquals, assertThrows } from "@std/assert";
import { getMinimumDependencyAgeArguments } from "../src/utils/minimum-dependency-age.util.ts";

Deno.test("getMinimumDependencyAgeArguments should disable Deno's default policy when omitted", () => {
  assertEquals(
    getMinimumDependencyAgeArguments(undefined, {
      supportsMinimumDependencyAge: true,
    }),
    ["--min-dep-age=0"],
  );

  assertEquals(
    getMinimumDependencyAgeArguments(undefined, {
      supportsMinimumDependencyAge: false,
    }),
    [],
  );
});

Deno.test("getMinimumDependencyAgeArguments should forward the configured value", () => {
  assertEquals(
    getMinimumDependencyAgeArguments("0", {
      supportsMinimumDependencyAge: true,
    }),
    ["--min-dep-age=0"],
  );
  assertEquals(
    getMinimumDependencyAgeArguments("120", {
      supportsMinimumDependencyAge: true,
    }),
    ["--min-dep-age=120"],
  );
  assertEquals(
    getMinimumDependencyAgeArguments("P2D", {
      supportsMinimumDependencyAge: true,
    }),
    ["--min-dep-age=P2D"],
  );
});

Deno.test("getMinimumDependencyAgeArguments should forward values on older Deno versions too", () => {
  assertEquals(
    getMinimumDependencyAgeArguments("120", {
      supportsMinimumDependencyAge: false,
    }),
    ["--min-dep-age=120"],
  );
});

Deno.test("getMinimumDependencyAgeArguments should trim surrounding whitespace", () => {
  assertEquals(getMinimumDependencyAgeArguments(" 120 "), [
    "--min-dep-age=120",
  ]);
});

Deno.test("getMinimumDependencyAgeArguments should reject empty values", () => {
  assertThrows(
    () => getMinimumDependencyAgeArguments("   "),
    Error,
    "The `--min-dep-age` option requires a non-empty value.",
  );
});

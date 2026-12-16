import { assertEquals, assertThrows } from "@std/assert";
import { parseEnvValuesOption } from "../src/utils/parse-env-values-option.util.ts";

Deno.test("parseEnvValuesOption should parse comma-separated assignments", () => {
  const values = parseEnvValuesOption("HOLA=123,API_KEY=sk_test,MODE=sandbox");

  assertEquals([...values.entries()], [
    ["HOLA", "123"],
    ["API_KEY", "sk_test"],
    ["MODE", "sandbox"],
  ]);
});

Deno.test("parseEnvValuesOption should trim spaces and ignore empty entries", () => {
  const values = parseEnvValuesOption(" HOLA = 123 , , MODE = sandbox ");

  assertEquals([...values.entries()], [
    ["HOLA", "123"],
    ["MODE", "sandbox"],
  ]);
});

Deno.test("parseEnvValuesOption should keep additional equals signs in values", () => {
  const values = parseEnvValuesOption(
    "TOKEN=abc=def,URL=https://example.com?a=1",
  );

  assertEquals(values.get("TOKEN"), "abc=def");
  assertEquals(values.get("URL"), "https://example.com?a=1");
});

Deno.test("parseEnvValuesOption should let the last duplicate key win", () => {
  const values = parseEnvValuesOption("MODE=first,MODE=last");

  assertEquals(values.get("MODE"), "last");
});

Deno.test("parseEnvValuesOption should allow empty values", () => {
  const values = parseEnvValuesOption("API_KEY=,MODE=sandbox");

  assertEquals(values.get("API_KEY"), "");
  assertEquals(values.get("MODE"), "sandbox");
});

Deno.test("parseEnvValuesOption should return an empty map when omitted or blank", () => {
  assertEquals(parseEnvValuesOption(), new Map());
  assertEquals(parseEnvValuesOption("   "), new Map());
});

Deno.test("parseEnvValuesOption should reject entries without an assignment", () => {
  assertThrows(
    () => parseEnvValuesOption("HOLA=123,INVALID"),
    Error,
    "Invalid --env-values entry 2: expected KEY=value.",
  );
});

Deno.test("parseEnvValuesOption should reject invalid variable names", () => {
  assertThrows(
    () => parseEnvValuesOption("1INVALID=value"),
    Error,
    'Invalid environment variable name "1INVALID" in --env-values.',
  );
});

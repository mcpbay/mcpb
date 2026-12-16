/**
 * Splits a command line into an executable and its arguments without
 * invoking a shell. Supports single/double quotes so arguments with spaces
 * (including Windows paths) stay as a single token.
 */
export function parseCommandLine(command: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let hasToken = false;

  const pushToken = () => {
    if (hasToken) {
      tokens.push(current);
      current = "";
      hasToken = false;
    }
  };

  for (let i = 0; i < command.length; i++) {
    const char = command[i];

    if (quote) {
      if (char === quote) {
        quote = null;
        continue;
      }

      if (
        quote === '"' && char === "\\" && command[i + 1] === '"'
      ) {
        current += '"';
        i++;
        continue;
      }

      current += char;
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      hasToken = true;
      continue;
    }

    if (/\s/.test(char)) {
      pushToken();
      continue;
    }

    current += char;
    hasToken = true;
  }

  pushToken();

  return tokens;
}

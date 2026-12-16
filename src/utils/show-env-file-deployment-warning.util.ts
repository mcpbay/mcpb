import { ENV_FILE_PATH } from "../constants/env-file-path.constant.ts";

export function showEnvFileDeploymentWarning(
  envFilePath = ENV_FILE_PATH,
) {
  console.log("");
  console.log(
    `IMPORTANT: Never upload \`${envFilePath}\` to any server or include it in a deployment.`,
  );
  console.log(
    `If this project is deployed to Vercel (for example, a Next.js project), add \`${envFilePath}\` to the \`.vercelignore\` file.`,
  );
  console.log(
    "Add it to other ignore files too when needed, for example `.dockerignore` or `.npmignore`.",
  );
  console.log("");
}

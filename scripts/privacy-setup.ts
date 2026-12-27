import {
  isPublicCommitEmail,
  normalizePrivacyValues,
} from "./privacy-check-core";
import { git, readLocalConfig } from "./privacy-git";

function currentIdentity(key: "user.email" | "user.name") {
  // Include inherited values before installing repository-local overrides.
  const result = git(["config", key], { allowFailure: true });
  return result.status === 0 ? result.stdout.trim() : "";
}

function addMissingValues(key: string, values: string[]) {
  const existing = new Set(
    readLocalConfig(key).map((value) => value.toLowerCase()),
  );
  for (const value of normalizePrivacyValues(values)) {
    if (!existing.has(value.toLowerCase()))
      git(["config", "--local", "--add", key, value]);
  }
}

try {
  const args = process.argv.slice(2);
  const options = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    if (!["--email", "--name"].includes(args[index]) || !args[index + 1]) {
      throw new Error(
        "Use privacy:setup [--email <GitHub-noreply-address>] [--name <public-alias>]",
      );
    }
    options.set(args[index], args[index + 1]);
  }
  const previousEmail = currentIdentity("user.email");
  const previousName = currentIdentity("user.name");
  const email = options.get("--email") ?? previousEmail;
  if (!isPublicCommitEmail(email)) {
    throw new Error(
      "Provide your GitHub noreply address using --email; no configuration was changed",
    );
  }
  const name =
    options.get("--name") ?? email.split("@")[0].replace(/^\d+\+/, "");
  if (!/^[a-z0-9][a-z0-9-]*(?:\[bot\])?$/i.test(name)) {
    throw new Error(
      "Provide a public account alias using --name; no configuration was changed",
    );
  }
  addMissingValues("privacy.blockedPattern", [
    isPublicCommitEmail(previousEmail) ? "" : previousEmail,
    /\s/.test(previousName) && previousName !== name ? previousName : "",
  ]);
  addMissingValues("privacy.allowedEmail", [email]);
  git(["config", "--local", "user.useConfigOnly", "true"]);
  git(["config", "--local", "user.name", name]);
  git(["config", "--local", "user.email", email]);
  git(["config", "--local", "core.hooksPath", ".githooks"]);
  console.log(
    "Repository-local public identity and privacy hooks configured. Previous private values were not printed.",
  );
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Privacy setup failed",
  );
  process.exit(1);
}

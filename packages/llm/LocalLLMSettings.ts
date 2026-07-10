import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface LocalLLMSettingsInput {
  provider?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

const LOCAL_ENV_FILE = ".env.local";

export async function loadLocalLLMSettings(cwd = process.cwd()) {
  const directory = resolveLocalSettingsDirectory(cwd);
  const values = parseEnv(await readLocalEnvFile(directory));
  applyLLMSettingsToProcess(values);
  return values;
}

export function loadLocalLLMSettingsSync(cwd = process.cwd()) {
  const directory = resolveLocalSettingsDirectory(cwd);
  const values = parseEnv(readLocalEnvFileSync(directory));
  applyLLMSettingsToProcess(values);
  return values;
}

export async function saveLocalLLMSettings(input: LocalLLMSettingsInput, cwd = process.cwd()) {
  const directory = resolveLocalSettingsDirectory(cwd);
  const file = path.join(directory, LOCAL_ENV_FILE);
  const values = parseEnv(await readLocalEnvFile(directory));
  const next = {
    ...values,
    LLM_PROVIDER: input.provider || values.LLM_PROVIDER || "openai",
    OPENAI_API_KEY: input.apiKey ?? values.OPENAI_API_KEY ?? "",
    OPENAI_BASE_URL: input.baseUrl ?? values.OPENAI_BASE_URL ?? "",
    OPENAI_MODEL: input.model ?? values.OPENAI_MODEL ?? ""
  };

  const rendered = renderEnv({
    ...values,
    LLM_PROVIDER: next.LLM_PROVIDER,
    OPENAI_API_KEY: next.OPENAI_API_KEY,
    OPENAI_BASE_URL: next.OPENAI_BASE_URL,
    OPENAI_MODEL: next.OPENAI_MODEL
  });
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, rendered, "utf8");
  applyLLMSettingsToProcess(next);
  return next;
}

export function resolveLocalSettingsDirectory(cwd = process.cwd()) {
  const start = path.resolve(cwd);
  let directory = start;

  while (true) {
    if (existsSync(path.join(directory, LOCAL_ENV_FILE)) || isWorkspaceRoot(directory)) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) return start;
    directory = parent;
  }
}

export function applyLLMSettingsToProcess(values: Record<string, string>) {
  for (const key of ["LLM_PROVIDER", "OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_MODEL"]) {
    if (values[key] !== undefined) process.env[key] = values[key];
  }
}

function parseEnv(raw: string) {
  const result: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [key, ...rest] = trimmed.split("=");
    result[key.trim()] = unquote(rest.join("=").trim());
  }
  return result;
}

function renderEnv(values: Record<string, string>) {
  const keys = Object.keys(values);
  const ordered = [
    ...keys.filter((key) => !["LLM_PROVIDER", "OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_MODEL"].includes(key)),
    "LLM_PROVIDER",
    "OPENAI_API_KEY",
    "OPENAI_BASE_URL",
    "OPENAI_MODEL"
  ];
  const seen = new Set<string>();
  return `${ordered
    .filter((key) => {
      if (seen.has(key)) return false;
      seen.add(key);
      return values[key] !== undefined;
    })
    .map((key) => `${key}=${quote(values[key] ?? "")}`)
    .join("\n")}\n`;
}

async function readLocalEnvFile(cwd: string) {
  try {
    return await readFile(path.join(cwd, LOCAL_ENV_FILE), "utf8");
  } catch {
    return "";
  }
}

function readLocalEnvFileSync(cwd: string) {
  try {
    return readFileSync(path.join(cwd, LOCAL_ENV_FILE), "utf8");
  } catch {
    return "";
  }
}

function isWorkspaceRoot(directory: string) {
  try {
    const packageJson = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8")) as {
      workspaces?: unknown;
    };
    return Array.isArray(packageJson.workspaces) || Boolean(packageJson.workspaces);
  } catch {
    return false;
  }
}

function quote(value: string) {
  if (!value || /[\s#"']/u.test(value)) return JSON.stringify(value);
  return value;
}

function unquote(value: string) {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }
  return value;
}

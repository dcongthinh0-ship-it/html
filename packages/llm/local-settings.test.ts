import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { loadLocalLLMSettings, resolveLocalSettingsDirectory, saveLocalLLMSettings } from "./LocalLLMSettings";

test("resolves local settings from a nested workspace directory", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "llm-settings-"));
  const studio = path.join(root, "apps", "studio");
  await mkdir(studio, { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({ workspaces: ["apps/*"] }));
  await writeFile(path.join(root, ".env.local"), "OPENAI_MODEL=qwen3.7-plus\n");

  assert.equal(resolveLocalSettingsDirectory(studio), root);
  assert.equal((await loadLocalLLMSettings(studio)).OPENAI_MODEL, "qwen3.7-plus");
});

test("saves settings at the workspace root", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "llm-settings-"));
  const studio = path.join(root, "apps", "studio");
  await mkdir(studio, { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({ workspaces: ["apps/*"] }));

  await saveLocalLLMSettings(
    {
      provider: "bailian",
      apiKey: "test-key",
      baseUrl: "https://example.com/v1",
      model: "qwen3.7-plus"
    },
    studio
  );

  const saved = await readFile(path.join(root, ".env.local"), "utf8");
  assert.match(saved, /OPENAI_MODEL=qwen3\.7-plus/);
  assert.equal(existsSync(path.join(studio, ".env.local")), false);
});

import { existsSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RpcInput } from "@getpaseo/plugin";
import { execCommand } from "@getpaseo/plugin/server";
import type { deleteSessionsRpc } from "../shared/delete";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveBin(envKey: string, name: string, extraPaths: string[]): string {
  const candidates = [
    process.env[envKey],
    join(homedir(), ".local", "bin", name),
    ...extraPaths,
    `/usr/local/bin/${name}`,
    `/opt/homebrew/bin/${name}`,
  ];
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }
  return name;
}

function getPaseoHome(): string {
  return process.env.PASEO_HOME || join(homedir(), ".paseo");
}

function extractUuid(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (UUID_RE.test(trimmed)) return trimmed;

  // Handle plugin-wrapped handles like: plugin:{"version":1,"data":{"sessionId":"<uuid>"}}
  if (trimmed.startsWith("plugin:")) {
    try {
      const parsed = JSON.parse(trimmed.slice("plugin:".length)) as {
        data?: { sessionId?: unknown; conversationId?: unknown };
      };
      const nested = parsed?.data?.sessionId ?? parsed?.data?.conversationId;
      if (typeof nested === "string" && UUID_RE.test(nested)) {
        return nested;
      }
    } catch {
      // Ignore malformed JSON
    }
  }
  return null;
}

async function removeIfExists(targetPath: string): Promise<boolean> {
  if (!existsSync(targetPath)) return false;
  await rm(targetPath, { recursive: true, force: true });
  return true;
}

async function cleanClaudeSessionFiles(sessionId: string, cwd?: string): Promise<number> {
  const claudeRoot = join(homedir(), ".claude");
  const projectsRoot = join(claudeRoot, "projects");
  let removed = 0;

  let foundInEncoded = false;
  if (cwd) {
    const dir = join(projectsRoot, cwd.replace(/[^a-zA-Z0-9-]/g, "-"));
    if (await removeIfExists(join(dir, `${sessionId}.jsonl`))) {
      removed++;
      foundInEncoded = true;
    }
    if (await removeIfExists(join(dir, sessionId))) {
      removed++;
      foundInEncoded = true;
    }
  }

  if (!foundInEncoded && existsSync(projectsRoot)) {
    try {
      const entries = await readdir(projectsRoot, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const dir = join(projectsRoot, entry.name);
        if (await removeIfExists(join(dir, `${sessionId}.jsonl`))) removed++;
        if (await removeIfExists(join(dir, sessionId))) removed++;
      }
    } catch {
      // Ignore unreadable directory
    }
  }

  if (await removeIfExists(join(claudeRoot, "file-history", sessionId))) removed++;
  if (await removeIfExists(join(claudeRoot, "session-env", sessionId))) removed++;

  return removed;
}

async function cleanCodexSessionFiles(sessionId: string): Promise<number> {
  const sessionsRoot = join(homedir(), ".codex", "sessions");
  if (!existsSync(sessionsRoot)) return 0;

  let removed = 0;
  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 4) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.name.includes(sessionId)) {
        if (await removeIfExists(fullPath)) removed++;
      }
    }
  }
  await walk(sessionsRoot, 0);
  return removed;
}

async function cleanAntigravitySession(conversationId: string): Promise<number> {
  const agyBin = resolveBin("AGY_BIN", "agy", []);
  try {
    await execCommand(agyBin, ["conversations", "clean", "--yes", conversationId], {
      timeout: 15_000,
    });
    return 1;
  } catch {
    return 0;
  }
}

export async function deleteSessions(input: RpcInput<typeof deleteSessionsRpc>) {
  const paseoBin = resolveBin("PASEO_BIN", "paseo", [
    "/Applications/Paseo.app/Contents/Resources/bin/paseo",
  ]);
  const paseoHome = getPaseoHome();
  const deletedIds: string[] = [];
  const failed: Array<{ id: string; error: string }> = [];
  let cleanedProviderFiles = 0;

  for (const item of input.items) {
    try {
      await execCommand(paseoBin, ["delete", item.id, "--home", paseoHome, "--json"], {
        timeout: 30_000,
      });
      deletedIds.push(item.id);

      await removeIfExists(
        join(paseoHome, "plugin-data", "better-paseo", "turn-usage", `${item.id}.json`),
      );

      if (input.cleanProviderFiles) {
        const uuid = extractUuid(item.sessionId);
        const provider = (item.provider ?? "").toLowerCase();
        if (uuid) {
          if (provider === "claude" || provider.startsWith("claude/")) {
            cleanedProviderFiles += await cleanClaudeSessionFiles(uuid, item.cwd);
          } else if (provider === "antigravity" || provider.startsWith("antigravity/")) {
            cleanedProviderFiles += await cleanAntigravitySession(uuid);
          } else if (provider === "codex" || provider.startsWith("codex/")) {
            cleanedProviderFiles += await cleanCodexSessionFiles(uuid);
          }
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failed.push({ id: item.id, error: message });
    }
  }

  return { deletedIds, failed, cleanedProviderFiles };
}

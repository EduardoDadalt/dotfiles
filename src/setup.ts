import {
  copyFile,
  cp,
  lstat,
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  unlink,
} from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import {
  displayPath,
  homeDir,
  isWindows,
  linkSpecs,
  type LinkSpec,
} from "./config.ts";

type LinkState = "linked" | "absent" | "conflict";

const args = Bun.argv.slice(2).filter((arg) => arg !== "--");
const apply = args.includes("--apply");
const dryRun = args.includes("--dry-run");
const unknownArgs = args.filter(
  (arg) => arg !== "--apply" && arg !== "--dry-run",
);

if (unknownArgs.length > 0 || apply === dryRun) {
  console.error("Uso: bun run setup -- --dry-run | --apply");
  process.exit(1);
}

const timestamp = new Date().toISOString().replaceAll(":", "-");
const backupRoot = join(
  homeDir,
  ".local",
  "state",
  "dotfiles",
  "backups",
  timestamp,
);
let createdBackup = false;

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function inspectLink(spec: LinkSpec): Promise<LinkState> {
  if (!(await exists(spec.target))) {
    return "absent";
  }

  const targetStats = await lstat(spec.target);
  if (spec.mode === "copy") {
    if (!targetStats.isFile()) {
      return "conflict";
    }
    const [source, target] = await Promise.all([
      readFile(spec.source),
      readFile(spec.target),
    ]);
    return source.equals(target) ? "linked" : "conflict";
  }

  if (!targetStats.isSymbolicLink()) {
    return "conflict";
  }

  try {
    const [sourcePath, targetPath] = await Promise.all([
      realpath(spec.source),
      realpath(spec.target),
    ]);
    return sourcePath === targetPath ? "linked" : "conflict";
  } catch {
    return "conflict";
  }
}

function backupPathFor(target: string): string {
  const relativeTarget = relative(homeDir, target);
  if (relativeTarget.startsWith("..")) {
    throw new Error(`Destino fora do diretório pessoal: ${target}`);
  }
  return join(backupRoot, relativeTarget);
}

async function movePath(source: string, target: string): Promise<void> {
  try {
    await rename(source, target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") {
      throw error;
    }

    await cp(source, target, {
      recursive: true,
      errorOnExist: true,
      force: false,
      verbatimSymlinks: true,
    });
    await rm(source, { recursive: true });
  }
}

async function applyLink(spec: LinkSpec, state: LinkState): Promise<void> {
  if (state === "linked") {
    console.log(`✓ ${spec.label}: já configurado`);
    return;
  }

  await mkdir(dirname(spec.target), { recursive: true });
  let backupPath: string | undefined;

  if (state === "conflict") {
    backupPath = backupPathFor(spec.target);
    await mkdir(dirname(backupPath), { recursive: true });
    await movePath(spec.target, backupPath);
    createdBackup = true;
  }

  try {
    if (spec.mode === "copy") {
      await copyFile(spec.source, spec.target);
    } else {
      // No Windows, junctions dispensam privilégio; links de arquivo exigem o
      // Modo de Desenvolvedor, que o bootstrap.ps1 ativa.
      const sourceStats = await lstat(spec.source);
      const directoryType = isWindows ? "junction" : "dir";
      await symlink(
        spec.source,
        spec.target,
        sourceStats.isDirectory() ? directoryType : "file",
      );
    }
  } catch (error) {
    if (await exists(spec.target)) {
      await unlink(spec.target);
    }
    if (backupPath) {
      await movePath(backupPath, spec.target);
    }
    throw error;
  }

  const backupMessage = backupPath
    ? ` (backup: ${displayPath(backupPath)})`
    : "";
  const arrow = spec.mode === "copy" ? "⇐ cópia de" : "→";
  console.log(
    `✓ ${spec.label}: ${displayPath(spec.target)} ${arrow} ${displayPath(spec.source)}${backupMessage}`,
  );
}

for (const spec of linkSpecs) {
  if (!(await exists(spec.source))) {
    throw new Error(`Fonte ausente: ${displayPath(spec.source)}`);
  }
}

const states = await Promise.all(
  linkSpecs.map(async (spec) => ({ spec, state: await inspectLink(spec) })),
);

if (dryRun) {
  console.log("Dry-run; nenhuma alteração será realizada.\n");
  for (const { spec, state } of states) {
    if (state === "linked") {
      console.log(`= ${spec.label}: já configurado`);
    } else if (state === "absent") {
      const action =
        spec.mode === "copy"
          ? `copiar ${displayPath(spec.source)} para ${displayPath(spec.target)}`
          : `criar ${displayPath(spec.target)} → ${displayPath(spec.source)}`;
      console.log(`+ ${spec.label}: ${action}`);
    } else {
      const action = spec.mode === "copy" ? "copiar o arquivo" : "criar o link";
      console.log(
        `~ ${spec.label}: mover o destino atual para backup e ${action}`,
      );
    }
  }
  process.exit(0);
}

for (const { spec, state } of states) {
  await applyLink(spec, state);
}

if (createdBackup) {
  console.log(`\nBackup criado em ${displayPath(backupRoot)}`);
}

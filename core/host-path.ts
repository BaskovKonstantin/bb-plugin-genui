// Host-flavored paths: a spec's files live on the environment's host, while
// the plugin server can run on another OS (a Linux environment on a Windows BB
// server). Resolving with node:path would turn "/srv/..." into a drive path.
// These follow BB's host-path rules, so paths resolve and compare by their own
// flavor (POSIX "/", Windows drive "C:\" or UNC "\\server\share\") wherever
// the code runs.

export type HostPathFlavor = "posix" | "windows";

interface ParsedHostPath {
  readonly flavor: HostPathFlavor;
  readonly root: string;
  readonly segments: readonly string[];
}

const WINDOWS_DRIVE_PATH = /^([A-Za-z]):(?:[\\/]+|$)/u;
const WINDOWS_UNC_PATH = /^[\\/]{2}([^\\/]+)[\\/]+([^\\/]+)(?:[\\/]+|$)/u;
const WINDOWS_SEPARATOR = /[\\/]+/u;

function collapseSegments(rawSegments: readonly string[]): string[] {
  const segments: string[] = [];
  for (const segment of rawSegments) {
    if (segment.length === 0 || segment === ".") continue;
    if (segment === "..") {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return segments;
}

function splitHostPathRoot(value: string): { flavor: HostPathFlavor; root: string; relativePath: string } | null {
  const drive = WINDOWS_DRIVE_PATH.exec(value);
  if (drive) {
    return { flavor: "windows", root: `${(drive[1] ?? "").toUpperCase()}:\\`, relativePath: value.slice(drive[0].length) };
  }
  const unc = WINDOWS_UNC_PATH.exec(value);
  if (unc) {
    return { flavor: "windows", root: `\\\\${unc[1] ?? ""}\\${unc[2] ?? ""}\\`, relativePath: value.slice(unc[0].length) };
  }
  if (value.startsWith("/")) return { flavor: "posix", root: "/", relativePath: value.slice(1) };
  return null;
}

function parseHostPath(value: string): ParsedHostPath | null {
  const split = splitHostPathRoot(value);
  if (split === null) return null;
  return {
    flavor: split.flavor,
    root: split.root,
    segments: collapseSegments(split.relativePath.split(split.flavor === "windows" ? WINDOWS_SEPARATOR : "/")),
  };
}

function formatHostPath(parsed: ParsedHostPath): string {
  if (parsed.flavor === "posix") return `/${parsed.segments.join("/")}`;
  if (parsed.segments.length === 0) return parsed.root;
  return `${parsed.root}${parsed.segments.join("\\")}`;
}

/** An absolute host path with `.` and `..` resolved, or null for a relative path. */
export function normalizeHostPath(value: string): string | null {
  const parsed = parseHostPath(value);
  return parsed === null ? null : formatHostPath(parsed);
}

export function isAbsoluteHostPath(value: string): boolean {
  return normalizeHostPath(value) !== null;
}

/** `value` resolved against the root's own path flavor: absolute in either flavor, or relative to the root. */
export function resolveHostPath({ rootPath, path: value }: { rootPath: string; path: string }): string | null {
  if (value.length === 0 || value.includes("\0") || rootPath.includes("\0")) return null;
  const absolute = normalizeHostPath(value);
  if (absolute !== null) return absolute;
  if (value.startsWith("\\") || /^[A-Za-z]:/u.test(value)) return null;
  const parsed = parseHostPath(rootPath);
  if (parsed === null) return null;
  const relativeSegments = value.split(parsed.flavor === "windows" ? WINDOWS_SEPARATOR : "/");
  return formatHostPath({ ...parsed, segments: collapseSegments([...parsed.segments, ...relativeSegments]) });
}

function comparisonSegments(parsed: ParsedHostPath): readonly string[] {
  return parsed.flavor === "windows" ? parsed.segments.map((segment) => segment.toLowerCase()) : parsed.segments;
}

function comparisonRoot(parsed: ParsedHostPath): string {
  return parsed.flavor === "windows" ? parsed.root.toLowerCase() : parsed.root;
}

/** Whether `candidatePath` lies at or below `rootPath` on the same path flavor. */
export function isHostPathWithin({ rootPath, candidatePath }: { rootPath: string; candidatePath: string }): boolean {
  const root = parseHostPath(rootPath);
  const candidate = parseHostPath(candidatePath);
  if (root === null || candidate === null || root.flavor !== candidate.flavor || comparisonRoot(root) !== comparisonRoot(candidate)) {
    return false;
  }
  const rootSegments = comparisonSegments(root);
  const candidateSegments = comparisonSegments(candidate);
  return rootSegments.length <= candidateSegments.length && rootSegments.every((segment, index) => segment === candidateSegments[index]);
}

/** `candidatePath` relative to `rootPath` with "/" separators when inside it, else null. */
export function getRelativeHostPath({ rootPath, candidatePath }: { rootPath: string; candidatePath: string }): string | null {
  if (!isHostPathWithin({ rootPath, candidatePath })) return null;
  const rootSegments = parseHostPath(rootPath)?.segments ?? [];
  const candidateSegments = parseHostPath(candidatePath)?.segments ?? [];
  return candidateSegments.slice(rootSegments.length).join("/");
}

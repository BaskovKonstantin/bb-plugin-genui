import { describe, expect, it } from "vitest";
import { getRelativeHostPath, isAbsoluteHostPath, isHostPathWithin, normalizeHostPath, resolveHostPath } from "./host-path";

describe("host paths", () => {
  it("normalizes POSIX and Windows drive paths by their own flavor", () => {
    expect(normalizeHostPath("/srv/../home/kon//project/")).toBe("/home/kon/project");
    expect(normalizeHostPath("C:/Users/me/../me/repo/")).toBe("C:\\Users\\me\\repo");
    expect(normalizeHostPath("c:\\repo\\.\\src")).toBe("C:\\repo\\src");
    expect(normalizeHostPath("\\\\server\\share\\dir/../file")).toBe("\\\\server\\share\\file");
    expect(normalizeHostPath("relative/path")).toBeNull();
    expect(isAbsoluteHostPath("D:\\repo")).toBe(true);
    expect(isAbsoluteHostPath("/srv/repo")).toBe(true);
    expect(isAbsoluteHostPath("repo/file.png")).toBe(false);
  });

  it("resolves relative paths in the root's flavor", () => {
    expect(resolveHostPath({ rootPath: "/srv/repo", path: "docs/shot.png" })).toBe("/srv/repo/docs/shot.png");
    expect(resolveHostPath({ rootPath: "C:\\Users\\me\\repo", path: "docs\\shot.png" })).toBe("C:\\Users\\me\\repo\\docs\\shot.png");
    expect(resolveHostPath({ rootPath: "C:\\Users\\me\\repo", path: "docs/shot.png" })).toBe("C:\\Users\\me\\repo\\docs\\shot.png");
    expect(resolveHostPath({ rootPath: "C:\\Users\\me\\repo", path: "/etc/passwd" })).toBe("/etc/passwd");
    expect(resolveHostPath({ rootPath: "/srv/repo", path: "C:\\Windows\\win.ini" })).toBe("C:\\Windows\\win.ini");
    expect(resolveHostPath({ rootPath: "C:\\repo", path: "\\relative-root" })).toBeNull();
  });

  it("checks containment by flavor and segments", () => {
    expect(isHostPathWithin({ rootPath: "/work/repo", candidatePath: "/work/repo/docs/a.png" })).toBe(true);
    expect(isHostPathWithin({ rootPath: "/work/repo", candidatePath: "/work/repo2/a.png" })).toBe(false);
    expect(isHostPathWithin({ rootPath: "C:\\Users\\Me\\repo", candidatePath: "c:\\users\\me\\repo\\docs\\a.png" })).toBe(true);
    expect(isHostPathWithin({ rootPath: "C:\\Users\\Me\\repo", candidatePath: "D:\\Users\\Me\\repo\\a.png" })).toBe(false);
    expect(isHostPathWithin({ rootPath: "/work/repo", candidatePath: "C:\\work\\repo\\a.png" })).toBe(false);
    expect(getRelativeHostPath({ rootPath: "C:\\Users\\Me\\repo", candidatePath: "c:\\users\\me\\repo\\docs\\a.png" })).toBe("docs/a.png");
    expect(getRelativeHostPath({ rootPath: "/work/repo", candidatePath: "/work/repo" })).toBe("");
    expect(getRelativeHostPath({ rootPath: "/work/repo", candidatePath: "/work/secrets.png" })).toBeNull();
  });
});

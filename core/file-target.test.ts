import { describe, expect, it } from "vitest";
import { fileOpenTarget } from "./file-target";

describe("fileOpenTarget", () => {
  const posix = { storage: "/home/u/.bb/thread-storage/thr_1", workspace: "/work/repo" };

  it("places POSIX paths in the storage, workspace, host /tmp or nowhere", () => {
    expect(fileOpenTarget("$BB_THREAD_STORAGE/reports/a.png", posix)).toEqual({ kind: "thread-storage", path: "reports/a.png" });
    expect(fileOpenTarget("docs/a.png", posix)).toEqual({ kind: "workspace", path: "docs/a.png" });
    expect(fileOpenTarget("/work/repo/docs/a.png", posix)).toEqual({ kind: "workspace", path: "docs/a.png" });
    expect(fileOpenTarget("/home/u/.bb/thread-storage/thr_1/reports/a.png", posix)).toEqual({
      kind: "thread-storage",
      path: "reports/a.png",
    });
    expect(fileOpenTarget("/tmp/shot.png", posix)).toEqual({ kind: "host", path: "/tmp/shot.png" });
    expect(fileOpenTarget("/etc/passwd", posix)).toBeNull();
  });

  it("places Windows absolute paths against Windows roots", () => {
    const windows = { storage: "C:\\Users\\me\\.bb\\thread-storage\\thr_1", workspace: "C:\\Users\\me\\repo" };
    expect(fileOpenTarget("C:\\Users\\me\\repo\\docs\\a.png", windows)).toEqual({ kind: "workspace", path: "docs/a.png" });
    expect(fileOpenTarget("c:/users/me/.bb/thread-storage/thr_1/reports/a.png", windows)).toEqual({
      kind: "thread-storage",
      path: "reports/a.png",
    });
    expect(fileOpenTarget("docs/a.png", windows)).toEqual({ kind: "workspace", path: "docs/a.png" });
    expect(fileOpenTarget("D:\\other\\a.png", windows)).toBeNull();
    expect(fileOpenTarget("/srv/repo/a.png", windows)).toBeNull();
  });
});

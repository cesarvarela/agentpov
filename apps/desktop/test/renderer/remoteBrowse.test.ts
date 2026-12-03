import { describe, expect, it } from "vitest";

import {
  crumbsFor,
  filterDirs,
  inputFor,
  joinPath,
  parentPath,
  splitBrowseInput,
} from "../../src/renderer/src/lib/remoteBrowse";

const HOME = "/home/me";

describe("splitBrowseInput", () => {
  it("lists home for empty input and ~", () => {
    expect(splitBrowseInput("", HOME)).toEqual({ dir: HOME, query: "" });
    expect(splitBrowseInput("  ~ ", HOME)).toEqual({ dir: HOME, query: "" });
    expect(splitBrowseInput("~/", HOME)).toEqual({ dir: HOME, query: "" });
  });

  it("filters by the text after the last slash", () => {
    expect(splitBrowseInput("~/projects/mon", HOME)).toEqual({
      dir: `${HOME}/projects`,
      query: "mon",
    });
    expect(splitBrowseInput("/srv/ap", HOME)).toEqual({ dir: "/srv", query: "ap" });
  });

  it("lists a folder unfiltered when the input ends with a slash", () => {
    expect(splitBrowseInput("~/projects/", HOME)).toEqual({ dir: `${HOME}/projects`, query: "" });
    expect(splitBrowseInput("/", HOME)).toEqual({ dir: "/", query: "" });
    expect(splitBrowseInput("/et", HOME)).toEqual({ dir: "/", query: "et" });
  });

  it("collapses doubled slashes", () => {
    expect(splitBrowseInput("~/projects//", HOME)).toEqual({ dir: `${HOME}/projects`, query: "" });
  });

  it("rejects relative paths", () => {
    expect(splitBrowseInput("projects", HOME)).toBeNull();
  });
});

describe("inputFor", () => {
  it("writes home-relative paths with ~ and a trailing slash", () => {
    expect(inputFor(HOME, HOME)).toBe("~/");
    expect(inputFor(`${HOME}/projects`, HOME)).toBe("~/projects/");
    expect(inputFor("/srv", HOME)).toBe("/srv/");
    expect(inputFor("/", HOME)).toBe("/");
  });

  it("round-trips through splitBrowseInput", () => {
    for (const dir of ["/", "/srv", HOME, `${HOME}/a/b`]) {
      expect(splitBrowseInput(inputFor(dir, HOME), HOME)).toEqual({ dir, query: "" });
    }
  });
});

describe("filterDirs", () => {
  const names = ["web", ".cache", "api", "Monitor", "my-monitor", "apps"];

  it("sorts case-insensitively and hides dot folders", () => {
    expect(filterDirs(names, "")).toEqual(["api", "apps", "Monitor", "my-monitor", "web"]);
  });

  it("puts prefix matches before substring matches", () => {
    expect(filterDirs(names, "mon")).toEqual(["Monitor", "my-monitor"]);
    expect(filterDirs(names, "ap")).toEqual(["api", "apps"]);
  });

  it("shows dot folders once the query starts with a dot", () => {
    expect(filterDirs(names, ".")).toEqual([".cache"]);
  });
});

describe("crumbsFor", () => {
  it("starts at ~ inside home", () => {
    expect(crumbsFor(`${HOME}/projects/app`, HOME)).toEqual([
      { label: "~", path: HOME },
      { label: "projects", path: `${HOME}/projects` },
      { label: "app", path: `${HOME}/projects/app` },
    ]);
  });

  it("starts at / outside home", () => {
    expect(crumbsFor("/srv/www", HOME)).toEqual([
      { label: "/", path: "/" },
      { label: "srv", path: "/srv" },
      { label: "www", path: "/srv/www" },
    ]);
    expect(crumbsFor("/", HOME)).toEqual([{ label: "/", path: "/" }]);
  });

  it("does not mistake a sibling of home for home", () => {
    expect(crumbsFor("/home/meow", HOME)[0]).toEqual({ label: "/", path: "/" });
  });
});

describe("joinPath and parentPath", () => {
  it("handle the root", () => {
    expect(joinPath("/", "srv")).toBe("/srv");
    expect(joinPath("/srv", "www")).toBe("/srv/www");
    expect(parentPath("/srv")).toBe("/");
    expect(parentPath("/")).toBe("/");
    expect(parentPath("/srv/www")).toBe("/srv");
  });
});

import { describe, expect, it } from "vitest";

import { buildDocsMap, readmeSections } from "./docs-map";

describe("docs map", () => {
  it("reads sections and their entries, skipping the table of contents and code blocks", () => {
    const sections = readmeSections("## Contents\n- [A](#a)\n## 🎧 Audio\n- [Foo](https://x) - a player\n```\n## Not a heading\n```\n### Players\n* [Bar](https://y)\n");
    expect(sections).toEqual([{ title: "Audio", entries: ["Foo", "Bar"], subsections: ["Players"] }]);
  });

  it("shows escaped section names the way readers see them", () => {
    expect(readmeSections("## C\\+\\+\n## C\\#\n").map((s) => s.title)).toEqual(["C++", "C#"]);
  });

  it("leaves repositories without a README alone", () => {
    expect(buildDocsMap({ paths: ["a.ts"], contents: new Map() }).nodes).toEqual([]);
  });

  it("connects scripts and automation only when the files show it", () => {
    const map = buildDocsMap({
      paths: ["README.md", "scripts/build.js", "data/apps.json", ".github/workflows/ci.yml"],
      contents: new Map([
        ["README.md", "## Apps\n- [One](https://x)\n"],
        ["scripts/build.js", 'const apps = require("../data/apps.json"); writeFile("README.md", render(apps));'],
        [".github/workflows/ci.yml", "name: Build list\njobs:\n  b:\n    steps:\n      - run: node scripts/build.js"],
      ]),
    });
    const text = map.edges.map((e) => `${e.source} ${e.label} ${e.target}`);
    expect(text).toEqual([
      "docs:readme lists 1 docs:section:apps",
      "docs:scripts writes docs:readme",
      "docs:scripts reads docs:data",
      "docs:workflows runs docs:scripts",
    ]);
    expect(map.nodes.find((n) => n.id === "docs:workflows")?.highlights).toEqual(["Build list"]);
  });
});

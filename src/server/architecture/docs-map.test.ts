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

  it("gives each script its own part and connects what the code shows", () => {
    const map = buildDocsMap({
      paths: ["README.md", "scripts/build.js", "data/apps.json", ".github/workflows/ci.yml", "run.sh"],
      contents: new Map([
        ["README.md", "## Apps\n- [One](https://x)\n"],
        ["scripts/build.js", 'const apps = require("../data/apps.json");\nconst res = await fetch("https://api.github.com/repos");\nwriteFile("README.md", render(apps));'],
        [".github/workflows/ci.yml", "name: Build list\njobs:\n  b:\n    steps:\n      - run: node scripts/build.js"],
        ["run.sh", "#!/bin/sh\n# crontab: 0 12 * * * sh run.sh\ngit pull\nnode scripts/build.js\ngit commit -m update\ngit push"],
      ]),
    });
    const text = map.edges.map((e) => `${e.source} ${e.label} ${e.target}`);
    expect(text).toEqual(
      expect.arrayContaining([
        "docs:readme lists 1 docs:section:apps",
        "docs:script:run-sh runs docs:script:scripts-build-js",
        "docs:script:scripts-build-js writes docs:readme",
        "docs:script:scripts-build-js writes docs:data",
        "docs:script:scripts-build-js calls docs:api:api-github-com",
        "docs:workflows runs docs:script:scripts-build-js",
      ]),
    );
    expect(map.nodes.find((n) => n.id === "docs:api:api-github-com")?.name).toBe("GitHub API");
    expect(map.nodes.find((n) => n.id === "docs:script:run-sh")?.description).toBe(
      "A shell script run every day at 12:00. It pulls the latest code, runs build.js and commits and pushes the results.",
    );
    expect(map.nodes.find((n) => n.id === "docs:workflows")?.highlights).toEqual(["Build list"]);
  });

  it("folds long READMEs and names folders", () => {
    const readme = ["## Sponsor me", "## Most Stars", ...Array.from({ length: 14 }, (_, i) => `## Lang${i}\n- [r](https://x)`)].join("\n");
    const map = buildDocsMap({ paths: ["README.md", "Top100/Python.md", "Top100/Go.md"], contents: new Map([["README.md", readme]]) });
    const names = map.nodes.map((n) => n.name);
    expect(names).toContain("Most Stars");
    expect(names).not.toContain("Sponsor me");
    expect(names).toContain("11 more sections");
    expect(names).toContain("Top100 pages");
  });
});

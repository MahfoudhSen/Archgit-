import { describe, expect, it } from "vitest";

import { extractImports } from "./imports";

describe("extractImports", () => {
  it("finds JS/TS imports, re-exports, require, dynamic imports and API calls", () => {
    const source = `
      import React from "react";
      import type { User } from "@/types/user";
      import { a, b } from './utils';
      import "./styles.css";
      export * from "../shared";
      export { thing } from "./thing";
      const fs = require("fs");
      const Chart = await import("./chart");
      // import ignored from "commented";
      /* import alsoIgnored from "block"; */
      fetch("/api/users");
      axios.post(\`/api/projects/\${id}/members\`);
    `;
    const result = extractImports("src/app/page.tsx", source);
    expect(result.specifiers.sort()).toEqual(
      ["react", "@/types/user", "./utils", "./styles.css", "../shared", "./thing", "fs", "./chart"].sort(),
    );
    expect(result.apiCalls).toEqual(["/api/users", "/api/projects/:param/members"]);
  });

  it("finds Python imports, including relative ones", () => {
    const source = `import os, json as j\nfrom django.db import models\nfrom .models import User\nfrom . import views, serializers\nfrom ..core.auth import login`;
    expect(extractImports("shop/views.py", source).specifiers.sort()).toEqual(
      ["os", "json", "django.db", ".models", ".views", ".serializers", "..core.auth"].sort(),
    );
  });

  it("finds Go and Java imports", () => {
    expect(extractImports("main.go", `import (\n  "fmt"\n  db "example.com/shop/internal/db"\n)\nimport "net/http"`).specifiers).toEqual([
      "net/http",
      "fmt",
      "example.com/shop/internal/db",
    ]);
    expect(extractImports("A.java", "import com.shop.service.UserService;\nimport static org.junit.Assert.*;").specifiers).toEqual([
      "com.shop.service.UserService",
      "org.junit.Assert",
    ]);
  });
});

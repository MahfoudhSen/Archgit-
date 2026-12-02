import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { adminEmails } = await import("./usage");

describe("adminEmails", () => {
  it("reads emails however they were typed into Vercel", () => {
    expect(adminEmails("me@gmail.com")).toEqual(["me@gmail.com"]);
    expect(adminEmails('"Me@Gmail.com"')).toEqual(["me@gmail.com"]);
    expect(adminEmails("ADMIN_EMAILS=me@gmail.com")).toEqual(["me@gmail.com"]);
    expect(adminEmails(" me@gmail.com ; you@school.edu\n")).toEqual(["me@gmail.com", "you@school.edu"]);
    expect(adminEmails("me@gmail.com, you@school.edu")).toEqual(["me@gmail.com", "you@school.edu"]);
    expect(adminEmails(undefined)).toEqual([]);
    expect(adminEmails("not an email")).toEqual([]);
  });
});

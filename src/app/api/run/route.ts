import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { currentUserId } from "@/server/auth";
import { createRateLimiter, fromPistonResponse, MAX_SOURCE_BYTES, MAX_STDIN_BYTES, toPistonRequest, type PistonResponse } from "@/server/runner/piston";

const allow = createRateLimiter(20, 60_000);

const schema = z.object({
  language: z.string().regex(/^[a-z+#]{1,20}$/),
  fileName: z.string().regex(/^[^/\\]{1,100}$/),
  source: z.string().max(MAX_SOURCE_BYTES),
  stdin: z.string().max(MAX_STDIN_BYTES),
});

/** Compiles and runs one file on the compile server, which isolates untrusted code. */
export async function POST(request: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const runnerUrl = process.env.CODE_RUNNER_URL;
  if (!runnerUrl) return NextResponse.json({ error: "The compile server isn't set up." }, { status: 503 });
  if (!allow(userId)) return NextResponse.json({ error: "That's a lot of runs. Wait a minute and try again." }, { status: 429 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "This file is too large to run." }, { status: 400 });

  try {
    const response = await fetch(`${runnerUrl.replace(/\/$/, "")}/api/v2/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(toPistonRequest(parsed.data)),
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
    const body = (await response.json()) as PistonResponse;
    if (!response.ok) return NextResponse.json({ error: body.message ?? "The compile server rejected this run." }, { status: 502 });
    return NextResponse.json(fromPistonResponse(body));
  } catch (error) {
    console.error("Compile server request failed", error);
    return NextResponse.json({ error: "Couldn't reach the compile server. Try again." }, { status: 502 });
  }
}

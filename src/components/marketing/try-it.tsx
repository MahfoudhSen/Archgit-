import Link from "next/link";

import { openCodebase } from "@/app/explore/actions";
import { AddCodebaseForm } from "@/components/project/add-codebase-form";

/** The homepage's closing step: map a repository right here, no account needed. */

const EXAMPLES = [
  { repo: "pallets/flask", name: "Flask" },
  { repo: "fastapi/fastapi", name: "FastAPI" },
  { repo: "monkeytypegame/monkeytype", name: "monkeytype" },
  { repo: "fastapi/full-stack-fastapi-template", name: "full-stack-fastapi-template" },
];

export function TryIt() {
  return (
    <div className="bg-card mx-auto max-w-2xl space-y-6 rounded-2xl border p-6 sm:p-10">
      <div className="space-y-2 text-center">
        <h2 id="try-it" className="text-3xl font-semibold tracking-tight text-balance">
          Map a codebase now.
        </h2>
        <p className="text-muted-foreground text-pretty">Paste a link to any public GitHub repository. You don&apos;t need an account.</p>
      </div>

      <AddCodebaseForm action={openCodebase} />

      <div className="space-y-2">
        <p className="text-muted-foreground text-center text-xs">Or open one of these:</p>
        <ul className="flex flex-wrap justify-center gap-2">
          {EXAMPLES.map(({ repo, name }) => (
            <li key={repo}>
              <Link
                href={`/explore/${repo}?from=example`}
                className="hover:bg-accent block rounded-full border px-3 py-1 font-mono text-xs transition-colors"
                title={repo}
              >
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="text-muted-foreground space-y-1 border-t pt-5 text-center text-sm text-pretty">
        <p>
          Shortcut: in any GitHub link, change <span className="text-foreground font-mono">github</span> to{" "}
          <span className="text-foreground font-mono">archgit</span>.
        </p>
        <p>
          Private repository?{" "}
          <Link href="/login" className="text-foreground underline underline-offset-4">
            Sign in with GitHub
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

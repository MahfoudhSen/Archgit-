import Link from "next/link";

import { AddCodebaseForm } from "@/components/project/add-codebase-form";
import { RecentCodebases } from "@/components/explore/recent-codebases";
import { openCodebase } from "./actions";

const EXAMPLES = [
  { repo: "monkeytypegame/monkeytype", about: "A typing test website, in TypeScript" },
  { repo: "pallets/flask", about: "A small Python web framework" },
  { repo: "fastapi/fastapi", about: "A fast Python framework for building APIs" },
  { repo: "EvanLi/Github-Ranking", about: "A big repo: 1.5 GB of daily data, mapped from its 3 scripts" },
];

export default function ExplorePage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-10">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">See how any public codebase works</h1>
        <p className="text-muted-foreground text-pretty">Paste a GitHub link to get its architecture map. You don&apos;t need an account.</p>
      </div>
      <AddCodebaseForm action={openCodebase} />
      <p className="text-muted-foreground text-sm text-pretty">
        Shortcut: on any GitHub repository, change <span className="text-foreground font-mono">github</span> to{" "}
        <span className="text-foreground font-mono">archgit</span> in the address. So{" "}
        <span className="font-mono">github.com/pallets/flask</span> becomes{" "}
        <Link href="/pallets/flask" className="text-foreground font-mono underline underline-offset-4">
          archgit.com/pallets/flask
        </Link>
        .
      </p>
      <section aria-labelledby="example-codebases" className="space-y-2">
        <h2 id="example-codebases" className="text-sm font-medium">
          Try one of these
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {EXAMPLES.map(({ repo, about }) => (
            <li key={repo}>
              <Link href={`/explore/${repo}?from=example`} className="bg-card hover:bg-accent/50 block h-full rounded-lg border px-3 py-2.5 transition-colors">
                <span className="block truncate font-mono text-xs">{repo}</span>
                <span className="text-muted-foreground mt-1 block text-xs">{about}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <RecentCodebases />
    </div>
  );
}

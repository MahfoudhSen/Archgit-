/** Landing copy in one place so sections stay presentational. */

export const NAV_LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#features", label: "The map" },
  { href: "#change", label: "Changes" },
  { href: "#learn", label: "Learning" },
] as const;

export const CTA = { href: "/signup", label: "Start building free" } as const;

export const HOW_STEPS = [
  { title: "Connect", body: "Bring a GitHub repository or start a new project. Nothing to install.", tag: "Repository connected" },
  { title: "Map", body: "Files are sorted into layers: pages, routes, services, data. Imports become edges.", tag: "Four layers found" },
  { title: "Explain", body: "Click any block and ask why it exists, what calls it and what breaks without it.", tag: "Explaining api/auth" },
  { title: "Track", body: "Every AI change lands on the map in blue, with what moved and why.", tag: "Change: sign-in added" },
] as const;

export const TOOLS = ["GitHub", "Next.js", "React", "TypeScript", "Supabase", "Postgres"] as const;

export const CONCEPTS = ["HTML", "CSS", "DOM", "Fetch", "REST", "Auth", "SQL", "JOIN", "React", "State", "Git", "Deploy", "Env vars", "Cache"] as const;

/** Example figures for one prompt applied to a small class project (illustrative). */
export const CHANGE_STATS = [
  { label: "Files", from: 18, to: 24 },
  { label: "API routes", from: 4, to: 7 },
  { label: "Tables", from: 2, to: 3 },
  { label: "Concepts explained", from: 0, to: 5 },
  { label: "Unexplained changes", from: 0, to: 0 },
] as const;

export const START_STEPS = [
  { title: "Create a free account", body: "The student tier covers your first projects.", cta: true },
  { title: "Connect a repository", body: "Pick a GitHub repo and branch, or start an empty project." },
  { title: "Read your map", body: "See every layer of the app and how the files connect." },
  { title: "Ask why", body: "Question any block, then let the AI make changes you can review." },
] as const;

export const FOOTER_COLUMNS = [
  { title: "PRODUCT", links: [["#how", "How it works"], ["#features", "The map"], ["#change", "Changes"]] },
  { title: "LEARN", links: [["#learn", "Learning record"], ["#scale", "Concepts"]] },
  { title: "ACCOUNT", links: [["/signup", "Sign up"], ["/login", "Sign in"]] },
] as const;

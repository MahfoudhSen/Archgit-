/** Runs once when a server starts. In production, reports missing settings loudly in the logs. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { deploymentProblems } = await import("./server/deploy-check");
  const problems = deploymentProblems(process.env);
  if (problems.length) {
    console.error(`ArchGit is missing deployment settings:\n- ${problems.join("\n- ")}\nAdd them in your host's environment variables and redeploy.`);
  }
}

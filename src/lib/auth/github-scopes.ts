/**
 * What signing in asks GitHub for. `repo` reads private repositories and pushes
 * notes when the user asks; `user:email` is what Supabase needs to create the
 * account; `read:user` identifies it.
 */
export const GITHUB_LOGIN_SCOPES = ["read:user", "user:email", "repo"];

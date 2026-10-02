/**
 * Sign-in methods offered in the UI (spec 8). Supabase Auth is the identity
 * layer; adding a provider later (GitHub, or "Sign in with ChatGPT" if it is
 * approved) means enabling it in Supabase and adding an entry here. Nothing
 * else in the app depends on which provider a user signed in with.
 */
export type OAuthProviderId = "google";

export type OAuthProvider = {
  id: OAuthProviderId;
  label: string;
};

export const OAUTH_PROVIDERS: OAuthProvider[] = [{ id: "google", label: "Continue with Google" }];

export function isOAuthProvider(value: unknown): value is OAuthProviderId {
  return OAUTH_PROVIDERS.some((provider) => provider.id === value);
}

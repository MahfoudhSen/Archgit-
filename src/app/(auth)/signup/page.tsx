import { redirect } from "next/navigation";

/** Signing in with GitHub creates the account, so old sign-up links go to the same place. */
export default function SignupPage() {
  redirect("/login");
}

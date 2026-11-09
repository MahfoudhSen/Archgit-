import type { Metadata } from "next";

import { ContactLine, LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What ArchGit stores, what it never stores, and who it shares data with.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="November 9, 2026">
      <p>
        ArchGit turns GitHub repositories into architecture maps. This page explains, in plain words, what we keep and why.
        We don&apos;t sell your data, and we don&apos;t show ads.
      </p>

      <h2>If you use ArchGit as a guest</h2>
      <ul>
        <li>You don&apos;t need an account. Maps of public repositories may be saved so the next visitor gets them faster.</li>
        <li>
          To stop abuse, we count how many maps each visitor makes per hour. We store a one-way scrambled code made from your
          network address, never the address itself, and delete it after a day.
        </li>
      </ul>

      <h2>If you sign in with GitHub</h2>
      <ul>
        <li>Your GitHub username, name, email address and profile picture, so we can show your account.</li>
        <li>
          A GitHub access token, stored encrypted, so ArchGit can read the repositories you choose and save notes to them
          when you ask it to.
        </li>
        <li>Your projects, their maps, a list of each repository&apos;s file names, and the notes you write.</li>
      </ul>
      <p>
        We read your code to draw the map. We don&apos;t keep copies of your source files, and we skip files that look like
        they hold secrets, such as <code>.env</code> files and private keys.
      </p>

      <h2>AI keys</h2>
      <p>
        If you add your own Claude or OpenAI key, it is kept only in your browser. Your browser sends requests to Anthropic or
        OpenAI directly, and the key never reaches our servers. Those requests are covered by that company&apos;s own privacy
        policy and are billed to your account with them.
      </p>

      <h2>Services we use</h2>
      <ul>
        <li>GitHub, to sign you in and read repositories.</li>
        <li>Supabase, to store accounts and maps.</li>
        <li>Vercel, to run the website. Its visitor counts are anonymous and use no cookies.</li>
        <li>Anthropic or OpenAI, only when a detailed map or a question uses AI.</li>
      </ul>

      <h2>Cookies</h2>
      <p>We use cookies only to keep you signed in. There are no advertising or tracking cookies.</p>

      <h2>Deleting your data</h2>
      <p>
        You can delete a project at any time, which removes its map and file list. To remove your whole account, contact us
        and we&apos;ll delete it. You can also revoke ArchGit&apos;s access in your GitHub settings under Applications.
      </p>

      <h2>Changes</h2>
      <p>If this policy changes, we&apos;ll update this page and the date at the top.</p>
      <ContactLine />
    </LegalPage>
  );
}

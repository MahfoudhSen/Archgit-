import type { Metadata } from "next";

import { ContactLine, LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "Terms of Use",
  description: "The rules for using ArchGit.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Use" updated="November 9, 2026">
      <p>By using ArchGit you agree to these terms. If you don&apos;t agree, please don&apos;t use the site.</p>

      <h2>What ArchGit does</h2>
      <p>
        ArchGit reads the code in a GitHub repository and draws a map of how its parts connect. Maps come from automatic
        analysis, and detailed maps and answers can use AI. Both can be incomplete or wrong, so check anything important
        against the code itself.
      </p>

      <h2>Your account and your code</h2>
      <ul>
        <li>Only connect repositories you have the right to access.</li>
        <li>Your code stays yours. You let ArchGit read it only to make maps and answer your questions.</li>
        <li>You&apos;re responsible for what happens under your account and for keeping your GitHub account secure.</li>
      </ul>

      <h2>Your own AI key</h2>
      <p>
        If you use your own Claude or OpenAI key, you pay that company for what you use, and their terms apply too. Keep your
        key private and set a spending limit with them.
      </p>

      <h2>Fair use</h2>
      <ul>
        <li>Don&apos;t try to break, overload or get around the limits of the site.</li>
        <li>Don&apos;t use ArchGit to break the law or anyone else&apos;s rights, including GitHub&apos;s terms.</li>
        <li>We may limit or close accounts that misuse the site.</li>
      </ul>

      <h2>No guarantees</h2>
      <p>
        ArchGit is provided as it is, without any promise that it will always be available or error-free. To the extent the law
        allows, we aren&apos;t liable for losses that come from using it.
      </p>

      <h2>Changes</h2>
      <p>We may update these terms. If we do, we&apos;ll change the date at the top of this page.</p>
      <ContactLine />
    </LegalPage>
  );
}

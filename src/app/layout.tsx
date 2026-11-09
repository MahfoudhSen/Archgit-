import { Analytics } from "@vercel/analytics/next";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: { default: "ArchGit: see how any codebase works", template: "%s · ArchGit" },
  description: SITE_DESCRIPTION,
  keywords: ["ArchGit", "architecture map", "code visualization", "GitHub", "codebase map", "software architecture"],
  openGraph: { type: "website", siteName: SITE_NAME, url: "/", title: "ArchGit: see how any codebase works", description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: "ArchGit: see how any codebase works", description: SITE_DESCRIPTION },
  // Proves to Google Search Console and Bing that this site is ours: paste their codes into Vercel.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {children}
        {/* Anonymous visit counts (no cookies, nothing personal), once Web Analytics is on in Vercel. */}
        <Analytics />
      </body>
    </html>
  );
}

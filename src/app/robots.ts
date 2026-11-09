import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/explore", "/login", "/privacy", "/terms"],
      // Signed-in pages are private, and each guest map page starts an analysis,
      // so crawlers must not walk through them.
      disallow: ["/dashboard", "/projects", "/learn", "/settings", "/api/", "/auth/", "/explore/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}

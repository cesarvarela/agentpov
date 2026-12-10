import type { MetadataRoute } from "next";

import { SITE_URL } from "./site";

export const dynamic = "force-static";

// Crawlers only read robots.txt at a host's root, so on github.io this file
// takes effect once the site moves to its own domain.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: new URL("sitemap.xml", SITE_URL).href,
  };
}

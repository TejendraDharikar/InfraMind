import type { MetadataRoute } from "next";
import { SITE } from "./lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    // The rest needs a session, and sends visitors without one to /login.
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/reset-password"] },
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}

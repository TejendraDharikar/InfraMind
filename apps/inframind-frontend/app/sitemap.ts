import type { MetadataRoute } from "next";
import { SITE } from "./lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE.url}/`, priority: 1 },
    { url: `${SITE.url}/register`, priority: 0.8 },
    { url: `${SITE.url}/login`, priority: 0.3 },
  ];
}

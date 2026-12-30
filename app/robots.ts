
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/admin", "/auth/", "/login"],
      },
    ],
    sitemap: "https://companyinfinity.com/sitemap.xml",
  };
}

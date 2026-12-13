import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://infinity-haisuperhero.vercel.app").replace(/\/$/, "");
  const now = new Date();
  return [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${baseUrl}/login`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}/build-network`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${baseUrl}/company`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
  ];
}

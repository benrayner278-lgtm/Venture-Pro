import type { MetadataRoute } from 'next';

const ORIGIN = 'https://www.venture-pro.io';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/signup', '/login', '/privacy', '/terms', '/cookies'].map((path) => ({
    url: `${ORIGIN}${path}`,
    lastModified: new Date(),
  }));
}

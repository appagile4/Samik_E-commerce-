import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Samik Shopping — Multi-Vendor Marketplace Nepal',
    short_name: 'Samik',
    description:
      'Shop groceries, electronics, fashion, and verified Nepal stores with real-time order, delivery, and support Web Push notifications.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FFFFFF',
    theme_color: '#0049C9',
    orientation: 'portrait',
    icons: [
      {
        src: '/samik-icon.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/samik-badge.png',
        sizes: '72x72',
        type: 'image/png',
        purpose: 'monochrome',
      },
    ],
  };
}

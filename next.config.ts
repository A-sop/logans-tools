import type { NextConfig } from 'next';

const dabosHosts = ['dabos.logans.tools', 'dabos.loganwilliams.com'] as const;

function dabosHostHas(value: (typeof dabosHosts)[number]) {
  return [{ type: 'host' as const, value }];
}

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    // Ensure PRD markdown files are available at runtime on Vercel.
    // The /gabc route reads these files using fs from the deployed bundle.
    '/gabc': ['src/docs/prd/**'],
  },
  async redirects() {
    const apexRedirect = (source: string, destination: string) =>
      (['logans.tools', 'www.logans.tools'] as const).map((value) => ({
        source,
        has: [{ type: 'host' as const, value }],
        destination,
        permanent: true,
      }));

    return [
      {
        source: '/dabos/divisions/:divisionId/dept/:deptId',
        destination: '/dabos/depts/:deptId',
        permanent: true,
      },
      ...apexRedirect('/dabos', 'https://dabos.logans.tools'),
      ...apexRedirect('/dabos/:path*', 'https://dabos.logans.tools/:path*'),
    ];
  },
  async rewrites() {
    return {
      beforeFiles: dabosHosts.flatMap((value) => [
        {
          source: '/',
          has: dabosHostHas(value),
          destination: '/dabos/read',
        },
        {
          source: '/dabos',
          has: dabosHostHas(value),
          destination: '/dabos/read',
        },
        {
          source:
            '/:path((?!dabos|api|_next|favicon\\.ico|robots\\.txt|sitemap\\.xml|sign-in|sign-up|clerk_).*)',
          has: dabosHostHas(value),
          destination: '/dabos/:path',
        },
      ]),
    };
  },
  async headers() {
    const noStore = [
      { key: 'Cache-Control', value: 'private, no-store, max-age=0, must-revalidate' },
      { key: 'CDN-Cache-Control', value: 'private, no-store' },
      { key: 'Vercel-CDN-Cache-Control', value: 'no-store' },
    ];
    return [
      { source: '/dabos/:path*', headers: noStore },
      ...dabosHosts.flatMap((value) => [
        { source: '/tasks/:path*', has: dabosHostHas(value), headers: noStore },
        { source: '/artifacts/:path*', has: dabosHostHas(value), headers: noStore },
      ]),
    ];
  },
};

export default nextConfig;

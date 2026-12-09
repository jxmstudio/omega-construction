import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Soro links to articles as /articles?post=<slug>; they live at /blog/<slug>.
      {
        source: "/articles",
        has: [{ type: "query", key: "post", value: "(?<post>[a-z0-9-]+)" }],
        destination: "/blog/:post",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;

export default {
  devIndicators: false,
  poweredByHeader: false,
  outputFileTracingExcludes: {
    "/*": ["./.desk-private/**/*", "./.env*", "./**/*.desk-backup.json"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

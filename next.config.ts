import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	output: "standalone",
	cacheComponents: true,
	partialPrefetching: true,
	// Ditanam saat build supaya UI tahu mode demo.
	// API membaca DEMO_MODE saat runtime.
	env: {
		NEXT_PUBLIC_DEMO_MODE:
			process.env.DEMO_MODE === "true" ? "true" : "false",
	},
	async headers() {
		return [
			{
				source: "/:path*",
				headers: [
					{ key: "X-Content-Type-Options", value: "nosniff" },
					{
						key: "Referrer-Policy",
						value: "strict-origin-when-cross-origin",
					},
					{ key: "X-Frame-Options", value: "DENY" },
					{
						key: "Permissions-Policy",
						value: [
							"camera=()",
							"microphone=()",
							"geolocation=()",
						].join(", "),
					},
				],
			},
		];
	},
	turbopack: {
		rules: {
			"*.css": {
				loaders: ["@tailwindcss/turbopack"],
				as: "*.css",
			},
		},
	},
};

export default nextConfig;

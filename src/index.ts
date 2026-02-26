import { Hono } from "hono";
import { Env } from "./types";
import { GeminiRoute } from "./routes/gemini";
// import { DebugRoute } from "./routes/debug";
import { apiKeyAuth } from "./middlewares/auth";
import { loggingMiddleware } from "./middlewares/logging";

/**
 * Gemini API Proxy Worker
 *
 * A Cloudflare Worker that provides a proxy to Google's Gemini API
 * with OAuth2 authentication via the Gemini CLI OAuth flow.
 *
 * Features:
 * - Direct Gemini API access with native request/response formats
 * - OAuth2 authentication with token caching via Cloudflare KV
 * - Support for multiple Gemini models (2.5 Pro, 2.5 Flash, etc.)
 * - Streaming responses in Gemini native format
 * - Debug and testing endpoints for troubleshooting
 */

// Create the main Hono app
const app = new Hono<{ Bindings: Env }>();

// Add logging middleware
app.use("*", loggingMiddleware);

// Add CORS headers for all requests
app.use("*", async (c, next) => {
	// Set CORS headers
	c.header("Access-Control-Allow-Origin", "*");
	c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
	c.header("Access-Control-Allow-Headers", "Content-Type, Authorization");

	// Handle preflight requests
	if (c.req.method === "OPTIONS") {
		c.status(204);
		return c.body(null);
	}

	await next();
});

// Apply API key authentication middleware to all API routes
app.use("/v1/*", apiKeyAuth);
app.route("/v1", GeminiRoute);

// Root endpoint - basic info about the service
app.get("/", (c) => {
	const requiresAuth = !!c.env.API_KEY;

	return c.json({
		name: "Gemini API Proxy Worker",
		description: "Direct proxy to Google Gemini API with OAuth2 authentication",
		version: "2.0.0",
		authentication: {
			required: requiresAuth,
			type: requiresAuth ? "Bearer token in Authorization header" : "None"
		},
		endpoints: {
			models: "/v1/models",
			model_info: "/v1/models/{model}",
			generate_content: "/v1/models/{model}:generateContent",
			stream_generate_content: "/v1/models/{model}:streamGenerateContent?alt=sse",
			debug: {
				cache: "/debug/cache",
				token_test: "/debug/token-test",
				full_test: "/debug/test"
			}
		},
		documentation: "https://github.com/gewoonjaap/gemini-cli-openai"
	});
});

// Health check endpoint
app.get("/health", (c) => {
	return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

export default app;

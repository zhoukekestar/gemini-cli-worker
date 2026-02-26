import { Hono } from "hono";
import { Env } from "../types";
import { AuthManager } from "../auth";
import { CODE_ASSIST_ENDPOINT, CODE_ASSIST_API_VERSION } from "../config";

/**
 * Gemini API Proxy Routes
 *
 * Proxy to Google Gemini API with minimal transformation - handles authentication and request wrapping.
 */
export const GeminiRoute = new Hono<{ Bindings: Env }>();

/**
 * Gemini API response types
 */
interface GeminiResponse {
	response?: {
		candidates?: unknown[];
		usageMetadata?: unknown;
	};
}

/**
 * Parse SSE stream from Gemini API
 */
async function* parseSSEStream(stream: ReadableStream<Uint8Array>): AsyncGenerator<GeminiResponse> {
	const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
	let buffer = "";
	let objectBuffer = "";

	while (true) {
		const { done, value } = await reader.read();
		if (done) {
			if (objectBuffer) {
				try {
					yield JSON.parse(objectBuffer);
				} catch (e) {
					console.error("Error parsing final SSE JSON object:", e);
				}
			}
			break;
		}

		buffer += value;
		const lines = buffer.split("\n");
		buffer = lines.pop() || "";

		for (const line of lines) {
			if (line.trim() === "") {
				if (objectBuffer) {
					try {
						yield JSON.parse(objectBuffer);
					} catch (e) {
						console.error("Error parsing SSE JSON object:", e);
					}
					objectBuffer = "";
				}
			} else if (line.startsWith("data: ")) {
				objectBuffer += line.substring(6);
			}
		}
	}
}

/**
 * Discover Google Cloud project for Gemini API access
 */
async function discoverProject(env: Env, authManager: AuthManager): Promise<string> {
	// Use environment variable if provided
	if (env.GEMINI_PROJECT_ID) {
		return env.GEMINI_PROJECT_ID;
	}

	// Otherwise discover via API
	const accessToken = authManager.getAccessToken();
	if (!accessToken) {
		throw new Error("No access token available");
	}

	const initialProjectId = "default-project";
	const discoveryUrl = `${CODE_ASSIST_ENDPOINT}/${CODE_ASSIST_API_VERSION}:loadCodeAssist`;

	const response = await fetch(discoveryUrl, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${accessToken}`,
			"Content-Type": "application/json"
		},
		body: JSON.stringify({
			cloudaicompanionProject: initialProjectId,
			metadata: { duetProject: initialProjectId }
		})
	});

	if (!response.ok) {
		throw new Error(`Project discovery failed: ${response.status}`);
	}

	const data = (await response.json()) as { cloudaicompanionProject?: string };
	if (!data.cloudaicompanionProject) {
		throw new Error("No project found. Please set GEMINI_PROJECT_ID environment variable.");
	}

	return data.cloudaicompanionProject;
}

/**
 * Proxy all requests to Gemini API
 * Matches pattern: /v1/* (any Gemini API endpoint)
 */
GeminiRoute.all("/*", async (c) => {
	try {
		// Initialize authentication
		const authManager = new AuthManager(c.env);
		await authManager.initializeAuth();

		const accessToken = authManager.getAccessToken();
		if (!accessToken) {
			return c.json({ error: { message: "Authentication failed", code: "auth_error" } }, 401);
		}

		// Discover project
		const project = await discoverProject(c.env, authManager);

		// Get the path after /v1
		const path = c.req.path.replace(/^\/v1/, "");

		// Parse request body if present
		let requestBody: Record<string, unknown> = {};
		if (c.req.method !== "GET" && c.req.method !== "HEAD") {
			const bodyText = await c.req.text();
			if (bodyText) {
				requestBody = JSON.parse(bodyText);
			}
		}

		// Extract model from path (e.g., /models/gemini-2.0-flash-exp:generateContent)
		const modelMatch = path.match(/\/models\/([^:]+)/);
		const modelId = modelMatch ? modelMatch[1] : undefined;

		// Determine the API endpoint
		let apiEndpoint: string;
		let wrappedBody: Record<string, unknown>;

		if (path.includes(":streamGenerateContent")) {
			// Streaming endpoint
			apiEndpoint = `${CODE_ASSIST_ENDPOINT}/${CODE_ASSIST_API_VERSION}:streamGenerateContent`;

			// Wrap request in Gemini format
			wrappedBody = {
				model: modelId,
				project: project,
				request: requestBody
			};
		} else if (path.includes(":generateContent")) {
			// Non-streaming endpoint
			apiEndpoint = `${CODE_ASSIST_ENDPOINT}/${CODE_ASSIST_API_VERSION}:generateContent`;

			// Wrap request in Gemini format
			wrappedBody = {
				model: modelId,
				project: project,
				request: requestBody
			};
		} else {
			// Other endpoints (like /models list)
			apiEndpoint = `${CODE_ASSIST_ENDPOINT}/${CODE_ASSIST_API_VERSION}${path}`;
			wrappedBody = requestBody;
		}

		// Add query parameters
		const url = new URL(apiEndpoint);
		const searchParams = new URL(c.req.url).searchParams;
		searchParams.forEach((value, key) => {
			url.searchParams.append(key, value);
		});

		console.log(`Proxying ${c.req.method} to: ${url.toString()}`);
		console.log(`Model: ${modelId}, Project: ${project}`);

		// Forward request to Gemini API
		const response = await fetch(url.toString(), {
			method: "POST",
			headers: {
				Authorization: `Bearer ${accessToken}`,
				"Content-Type": "application/json"
			},
			body: JSON.stringify(wrappedBody)
		});

		if (!response.ok) {
			const errorText = await response.text();
			console.error(`Gemini API error: ${response.status}`, errorText);
			return new Response(errorText, {
				status: response.status,
				headers: { "Content-Type": "application/json" }
			});
		}

		// Check if response is streaming (SSE)
		const contentType = response.headers.get("content-type") || "";
		const isStreaming = contentType.includes("text/event-stream") || url.searchParams.get("alt") === "sse";

		if (isStreaming && response.body) {
			// Parse and unwrap SSE stream
			const { readable, writable } = new TransformStream();
			const writer = writable.getWriter();
			const encoder = new TextEncoder();

			// Process stream in background
			(async () => {
				try {
					for await (const geminiResponse of parseSSEStream(response.body!)) {
						// Unwrap the response.candidates structure
						if (geminiResponse.response?.candidates) {
							const unwrapped = {
								candidates: geminiResponse.response.candidates,
								usageMetadata: geminiResponse.response.usageMetadata
							};
							await writer.write(encoder.encode(`data: ${JSON.stringify(unwrapped)}\n\n`));
						}
					}
					// Send [DONE] marker
					await writer.write(encoder.encode("data: [DONE]\n\n"));
					await writer.close();
				} catch (error) {
					console.error("Stream processing error:", error);
					await writer.close();
				}
			})();

			return new Response(readable, {
				status: response.status,
				headers: {
					"Content-Type": "text/event-stream",
					"Cache-Control": "no-cache",
					Connection: "keep-alive"
				}
			});
		} else {
			// Non-streaming response - unwrap the response structure
			const data = (await response.json()) as { response?: { candidates?: unknown[]; usageMetadata?: unknown } };

			// Unwrap response.candidates to match standard Gemini API format
			const unwrapped = {
				candidates: data.response?.candidates || [],
				usageMetadata: data.response?.usageMetadata
			};

			return new Response(JSON.stringify(unwrapped), {
				status: response.status,
				headers: {
					"Content-Type": "application/json"
				}
			});
		}
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		console.error("Proxy error:", errorMessage);
		return c.json(
			{
				error: {
					message: "Proxy request failed",
					details: errorMessage
				}
			},
			500
		);
	}
});

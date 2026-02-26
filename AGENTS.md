# Agent Guidelines for Gemini API Proxy Worker

This document provides essential information for AI coding agents working on this Cloudflare Workers project that provides a pure proxy to Google's Gemini API.

## Project Overview

**Tech Stack**: Cloudflare Workers, Hono web framework, TypeScript, Gemini API
**Purpose**: Pure proxy to Gemini API with OAuth2 authentication - all requests are forwarded directly without modification

## Build, Lint, and Test Commands

### Development

```bash
npm run dev          # Start development server with hot reload
npm run build        # Build and validate (dry-run deployment to dist/)
npm run deploy       # Deploy to Cloudflare Workers
```

### Code Quality (REQUIRED before commits)

```bash
npm run lint         # Run ESLint + TypeScript type checking
npm run lint:fix     # Auto-fix ESLint issues
npm run tsc          # TypeScript type checking only
npm run format       # Format code with Prettier
npm run format:check # Check formatting without changes
```

### Docker (Alternative Development)

```bash
npm run docker:dev   # Build and start with docker-compose
npm run docker:start # Start existing containers
npm run docker:stop  # Stop containers
```

**CRITICAL**: Always run `npm run lint` and `npm run build` before committing. Both must pass without errors.

## Project Structure

```
src/
├── index.ts                 # Main Hono app entry point
├── types.ts                 # Core TypeScript interfaces
├── config.ts                # Configuration constants
├── auth.ts                  # OAuth2 authentication manager
├── routes/
│   ├── gemini.ts           # Pure proxy route - forwards all requests to Gemini
│   └── debug.ts            # Debug and health check routes
└── middlewares/
    ├── auth.ts             # Authentication middleware
    └── logging.ts          # Request logging middleware
```

## Code Style Guidelines

### TypeScript Standards

**Type Safety**

- NEVER use `any` type - use proper TypeScript types
- Import types from `src/types.ts` for consistency
- Create interfaces for complex objects and API responses
- Use type guards for runtime type checking when needed

**Example**:

```typescript
// ❌ Bad
function processData(data: any) { ... }

// ✅ Good
interface GeminiRequest {
  contents: unknown[];
  generationConfig?: unknown;
}
function processData(data: GeminiRequest) { ... }
```

### Imports

- Use absolute imports from `src/` directory
- Group imports: external packages → internal modules → types
- Import types separately when possible: `import type { Foo } from "./types"`

### Formatting (Prettier)

- **Print width**: 120 characters
- **Trailing commas**: None
- **Tabs**: Use tabs (as per .prettierrc)
- Run `npm run format` before committing

### Naming Conventions

- **Files**: kebab-case (e.g., `stream-transformer.ts`, `native-tools-manager.ts`)
- **Classes**: PascalCase (e.g., `AuthManager`, `GeminiApiClient`)
- **Functions/Variables**: camelCase (e.g., `initializeAuth`, `accessToken`)
- **Constants**: UPPER_SNAKE_CASE (e.g., `DEFAULT_THINKING_BUDGET`)
- **Interfaces**: PascalCase (e.g., `ChatCompletionRequest`, `ModelInfo`)
- **Types**: PascalCase (e.g., `SafetyThreshold`, `EffortLevel`)

### Error Handling

**Always handle errors gracefully**:

```typescript
try {
	// Operation
} catch (error) {
	const errorMessage = error instanceof Error ? error.message : String(error);
	console.error("Descriptive context:", errorMessage);
	return c.json({ error: "User-friendly message" }, 500);
}
```

- Use proper HTTP status codes (400 for client errors, 500 for server errors)
- Log errors with descriptive context for debugging
- Return user-friendly error messages in API responses
- Never expose sensitive information in error messages

### Documentation

**JSDoc Comments** for public methods:

```typescript
/**
 * Initializes OAuth2 authentication with token caching.
 * @throws {Error} If GCP_SERVICE_ACCOUNT is not configured
 */
public async initializeAuth(): Promise<void> { ... }
```

**Inline Comments** for complex logic:

```typescript
// Handle effort level mapping to thinking_budget (check multiple locations for client compatibility)
const reasoning_effort = body.reasoning_effort || body.extra_body?.reasoning_effort;
```

## Architecture Patterns

### Request Flow

1. **Route Handler** (`routes/gemini.ts`) → Receives HTTP request
2. **Middleware** (`middlewares/auth.ts`) → Validates authentication
3. **Auth Manager** (`auth.ts`) → Manages OAuth2 tokens with KV caching
4. **Proxy** → Forwards request directly to Gemini API with authentication
5. **Response** → Returns Gemini response directly (streaming or non-streaming)

### Environment Configuration

All configuration uses environment variables (see `Env` interface in `types.ts`):

- Use `c.env.VARIABLE_NAME` to access in route handlers
- Provide sensible defaults where possible
- Document new environment variables in README.md
- Use `API_KEY` instead of `OPENAI_API_KEY` for authentication

### Cloudflare Workers Constraints

- **Bundle size**: Keep under 1MB compressed
- **Memory**: Optimize for Workers memory limits
- **CPU time**: Avoid long-running synchronous operations
- **KV Storage**: Use for token caching (`GEMINI_CLI_KV` namespace)

## Security Best Practices

- **Never log sensitive data** (tokens, credentials, API keys)
- **Validate all inputs** before processing (use `utils/validation.ts`)
- **Use proper CORS headers** (already configured in `index.ts`)
- **Implement authentication** via `OPENAI_API_KEY` environment variable

## Feature Development Checklist

When implementing new features:

- [ ] Define types in `src/types.ts`
- [ ] Add constants to `src/constants.ts` if needed
- [ ] Implement with proper error handling
- [ ] Add JSDoc comments for public APIs
- [ ] Update README.md with new functionality
- [ ] Run `npm run lint` and fix all issues
- [ ] Run `npm run build` and ensure it passes
- [ ] Test locally with `npm run dev`

## Common Patterns

### Adding a New Route

```typescript
// In routes/gemini.ts or routes/debug.ts
GeminiRoute.post("/new-endpoint", async (c) => {
	try {
		const body = await c.req.json<NewRequestType>();
		// Implementation
		return c.json({ result: "success" });
	} catch (error) {
		console.error("Error in new endpoint:", error);
		return c.json({ error: "Failed to process request" }, 500);
	}
});
```

### Adding Configuration Constants

```typescript
// 1. Add to src/constants.ts
export const NEW_CONFIG_VALUE = 42;

// 2. Import and use
import { NEW_CONFIG_VALUE } from "./constants";

// 3. Document in README.md if user-facing
```

### Working with Gemini API

```typescript
const authManager = new AuthManager(c.env);
await authManager.initializeAuth();
const geminiClient = new GeminiApiClient(c.env, authManager);
const response = await geminiClient.streamContent(/* params */);
```

## GitHub Copilot Instructions Integration

This project includes comprehensive GitHub Copilot instructions at `.github/copilot-instructions.md`. Key points:

- Always run lint and build before submitting features
- Use constants from `src/constants.ts` instead of magic values
- Follow TypeScript best practices (no `any` types)
- Update README.md when adding features or changing API behavior
- Document environment variables and configuration options

## ESLint Configuration

Strict unused variable checking is enabled:

- All unused variables are flagged as errors
- All unused function arguments are flagged as errors
- No ignore patterns for caught errors

This ensures clean, maintainable code. Remove unused imports and variables immediately.

## Notes for AI Agents

- This is a **Cloudflare Workers** project, not Node.js - some APIs differ
- **Hono** is the web framework (similar to Express but for Workers)
- **No test suite** currently exists - manual testing via `npm run dev`
- **OAuth2 flow** uses Gemini CLI credentials stored in KV cache
- **Streaming responses** use Server-Sent Events (SSE) format in Gemini native format
- **Direct Gemini API proxy** - no format conversion, native request/response formats

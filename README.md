# 🚀 Gemini API Proxy Worker

A Cloudflare Worker that provides a pure proxy to Google's Gemini API with OAuth2 authentication.

## ✨ Features

- 🔐 **OAuth2 Authentication** - Uses Google account credentials via Gemini CLI
- 🎯 **Pure Proxy** - Direct passthrough to Gemini API
- 🔄 **Smart Token Caching** - Automatic token refresh with Cloudflare KV
- ⚡ **Edge Deployment** - Global low-latency access
- 🆓 **Free Tier** - Leverage Google's free tier through Code Assist API

## 🛠️ Setup

### 1. Get OAuth2 Credentials

Install and authenticate with Gemini CLI:

```bash
npm install -g @google/gemini-cli
gemini
```

Select `● Login with Google` and authenticate. Find credentials at:

- **macOS/Linux**: `~/.gemini/oauth_creds.json`
- **Windows**: `C:\Users\USERNAME\.gemini\oauth_creds.json`

### 2. Create KV Namespace

```bash
wrangler kv namespace create "GEMINI_CLI_KV"
```

Update `wrangler.toml` with the returned namespace ID.

### 3. Configure Environment

Create `.dev.vars` file:

```env
GCP_SERVICE_ACCOUNT={"access_token":"...","refresh_token":"..."}
API_KEY=sk-your-secret-key-here
GEMINI_PROJECT_ID=your-project-id  # Optional
```

Copy the entire JSON from `oauth_creds.json` as the `GCP_SERVICE_ACCOUNT` value.

### 4. Deploy

```bash
npm install
npm run deploy
```

## 💻 Usage

All endpoints follow Google's Gemini API structure at `/v1/*`.

### List Models

```bash
curl https://your-worker.workers.dev/v1/models \
  -H "Authorization: Bearer sk-your-key"
```

### Generate Content (Non-Streaming)

```bash
curl -X POST https://your-worker.workers.dev/v1/models/gemini-2.0-flash-exp:generateContent \
  -H "Authorization: Bearer sk-your-key" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [{
      "role": "user",
      "parts": [{"text": "Hello!"}]
    }]
  }'
```

### Stream Generate Content (SSE)

```bash
curl -X POST "https://your-worker.workers.dev/v1/models/gemini-2.0-flash-exp:streamGenerateContent?alt=sse" \
  -H "Authorization: Bearer sk-your-key" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [{
      "role": "user",
      "parts": [{"text": "Count to 5"}]
    }]
  }'
```

### With Images

```bash
curl -X POST https://your-worker.workers.dev/v1/models/gemini-2.0-flash-exp:generateContent \
  -H "Authorization: Bearer sk-your-key" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [{
      "role": "user",
      "parts": [
        {"text": "What is in this image?"},
        {
          "inlineData": {
            "mimeType": "image/jpeg",
            "data": "base64_encoded_image_data"
          }
        }
      ]
    }]
  }'
```

## 🔧 Configuration

### Environment Variables

| Variable              | Required | Description                                          |
| --------------------- | -------- | ---------------------------------------------------- |
| `GCP_SERVICE_ACCOUNT` | Yes      | OAuth2 credentials JSON from Gemini CLI              |
| `API_KEY`             | No       | API key for authentication (recommended)             |
| `GEMINI_PROJECT_ID`   | No       | Google Cloud project ID (auto-discovered if not set) |

### KV Namespace

| Binding         | Purpose                              |
| --------------- | ------------------------------------ |
| `GEMINI_CLI_KV` | Token caching and session management |

## 🐛 Debug Endpoints

- `GET /debug/cache` - Check token cache status
- `POST /debug/token-test` - Test authentication
- `GET /health` - Health check

## 📚 API Reference

This proxy forwards all requests directly to Google's Gemini API. For complete API documentation, see:

- [Gemini API Documentation](https://ai.google.dev/gemini-api/docs)
- [Available Models](https://ai.google.dev/gemini-api/docs/models)

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

Deep inspired by [GewoonJaap/gemini-cli-openai](https://github.com/GewoonJaap/gemini-cli-openai) thanks a lot.

## 📄 License

MIT License - see LICENSE file for details.

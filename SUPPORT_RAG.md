# SmartPlace Support Chatbot with Ollama RAG

## Architecture

The support chatbot is isolated from recommendation intent analysis:

1. The user sends a support message to `/api/support`.
2. Ollama embeds the message.
3. The backend ranks support knowledge chunks from MongoDB with cosine similarity.
4. The retrieved context and recent conversation history are sent to Ollama chat.
5. The conversation and RAG source metadata are stored in MongoDB.

Redis and the recommendation worker are not required for support chat.

## Prerequisites

- MongoDB is running and `MONGO_URI` is valid.
- Ollama is installed and running on `http://127.0.0.1:11434` by default.
- Backend dependencies are installed with `npm install`.

Install the default local models:

```powershell
ollama pull qwen2.5:3b
ollama pull nomic-embed-text
```

The model names can be changed in `.env`:

```dotenv
SUPPORT_OLLAMA_BASE_URL=http://127.0.0.1:11434
SUPPORT_OLLAMA_CHAT_MODEL=qwen2.5:3b
SUPPORT_OLLAMA_EMBED_MODEL=nomic-embed-text
SUPPORT_OLLAMA_TIMEOUT_MS=120000
SUPPORT_RAG_TOP_K=4
SUPPORT_RAG_MIN_SCORE=0.15
```

`OLLAMA_INTENT_MODEL` remains separate and is only used by place-intent analysis.

## Build the knowledge index

Run this after MongoDB and Ollama are ready:

```powershell
npm run support:ingest
```

The command reads `knowledge/support/*.md`, creates embeddings, upserts chunks, and removes stale chunks for the configured embedding model. It is safe to run repeatedly. Re-run it after editing support Markdown or changing the embedding model.

## Run and test

Start the backend:

```powershell
npm run dev
```

Start the frontend from `frontend/smart-tourism-frontend`:

```powershell
npm install
npm run dev
```

Sign in and open the support button in the bottom-right corner. The widget checks `/api/support/health` and reports whether Ollama, both models, and the knowledge index are ready.

## API

All routes require a valid application JWT:

- `GET /api/support/health`
- `GET /api/support/conversations`
- `POST /api/support/conversations`
- `GET /api/support/conversations/:conversationId`
- `POST /api/support/conversations/:conversationId/messages`

Create-conversation body:

```json
{
  "channel": "chatbot",
  "message": "Why are no nearby places displayed?"
}
```

Follow-up body:

```json
{
  "message": "How do I seed the place data?"
}
```

Messages are limited to 2,000 characters. Conversation access is restricted to the owner.

## Failure behavior

- Ollama offline: support returns `503`; the rest of the API remains available.
- Missing model: support returns the exact `ollama pull` command.
- Missing knowledge index: support asks for `npm run support:ingest`.
- Slow model: support returns `504` after `SUPPORT_OLLAMA_TIMEOUT_MS`.

# VEXORA AI — Starter project

A mobile-first AI assistant web app starter using the VEXORA dark space-inspired identity.

## Included
- Welcome, Home, Chat, History, Explore, Settings and Privacy screens
- Responsive layout and installable PWA manifest
- Local conversation history (browser local storage)
- Server-side AI endpoint at `/api/chat`
- Provider API key kept on the server, never in browser JavaScript
- Initial privacy notice and icon

## Important limitations
This is a working starter, not a finished commercial AI service.
- AI replies require an API provider key and may incur usage costs.
- Web search, image generation, accounts, cloud sync, payments, and trend analytics are not connected yet.
- The trend-analysis idea must use public, aggregated, consent-based, or licensed data. VEXORA must not access private individual search histories.
- The privacy page is a prototype notice, not legal advice or a final jurisdiction-specific policy.

## Deploy using Vercel
1. Create a GitHub repository and upload the contents of this folder.
2. Import the repository into Vercel.
3. In Vercel Project Settings → Environment Variables, add:
   - `AI_API_KEY`: your provider's secret API key
   - `AI_BASE_URL`: provider's OpenAI-compatible API base URL (default `https://api.openai.com/v1`)
   - `AI_MODEL`: a model supported by that provider
4. Redeploy after adding environment variables.
5. Open the deployment URL and test a chat.

Do not put the API key in `public/app.js`, HTML, screenshots, or a public GitHub repository.
An API provider may require an account, age eligibility, billing setup, or guardian involvement. Do not bypass those requirements. Ask a parent/guardian to handle any account or payment setup that requires an adult.

## Run locally
Requires Node.js 18+ and Vercel CLI:
```bash
npm install
npx vercel dev
```
Then open the local URL printed by Vercel.

## Before public launch
- Replace the prototype privacy notice with a complete policy.
- Add verified contact and operator information.
- Review provider data handling, retention, and applicable laws.
- Add authentication and abuse/rate-limit protections if accounts are introduced.
- Add accessibility testing and security review.
- Add a clear way to delete account data if cloud accounts are implemented.

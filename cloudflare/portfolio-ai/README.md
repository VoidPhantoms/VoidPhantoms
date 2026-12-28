
# VoidPhantoms Portfolio AI Worker

This Worker powers the floating Void AI portfolio assistant on GitHub Pages. It calls Cloudflare Workers AI using Google Gemma 4 26B A4B Instruct. The browser never receives a Cloudflare API token.

## Deploy through Cloudflare Workers Builds (tablet-friendly)

1. Open the Cloudflare dashboard and go to **Workers & Pages**.
2. Choose **Create application**, then **GitHub**.
3. Connect the GitHub account if prompted and select **VoidPhantoms/VoidPhantoms**.
4. Set the production branch to **main**.
5. Set the **Root directory** to **cloudflare/portfolio-ai**.
6. Keep the Worker name exactly **voidphantoms-portfolio-ai** (it is set in wrangler.toml).
7. Keep the deploy command as **npx wrangler deploy**, then save and deploy.

Cloudflare Workers Builds reads the AI and rate-limit bindings from wrangler.toml. The repository is public, so do not put account tokens or secrets in this folder.

## Expected endpoint

The portfolio currently points to:

**https://voidphantoms-portfolio-ai.camelgoga451.workers.dev**

After deployment, open that address followed by /health. A successful response contains ok: true and the configured model ID. If your Cloudflare workers.dev subdomain is not camelgoga451, update the data-endpoint attribute for #vp-ai-shell in the portfolio root index.html, commit the change to main, and allow GitHub Pages to rebuild.

## Local test

From this directory, run npm install, then npm test. The tests use a mocked AI binding. They do not send inference requests or consume Workers AI Neurons.

## Limits and protections

- Only the portfolio origin https://voidphantoms.github.io may call the chat route from a browser.
- Requests are limited to 12 KiB; up to eight conversation messages are accepted, each at most 1,200 characters.
- Cloudflare's Rate Limiting binding permits 10 requests per 60 seconds per IP and Cloudflare location. Cloudflare documents these limits as approximate, not globally strict.
- Responses are not cached. Visitor messages are passed to Cloudflare Workers AI for inference and are not stored by this Worker.
- The model is capped at 112 output tokens. Replies target one direct sentence (32 words), with a server-side ceiling of 40 words. Obvious spelling errors are interpreted using the question and recent conversation context; genuinely ambiguous requests receive one short clarification question.
- Workers AI has a daily free allocation of 10,000 Neurons. It is a quota, not unlimited use; requests can fail after the daily allowance is reached.

## References

- Cloudflare Workers Builds: https://developers.cloudflare.com/workers/ci-cd/builds/
- Workers AI bindings: https://developers.cloudflare.com/workers-ai/configuration/bindings/
- Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Workers Rate Limiting API: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/

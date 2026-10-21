# FindFile — download search MVP

A responsive download-focused search interface backed by Brave Search API. It has no database and does not host files. Search requests go through a server-side endpoint so the API key is not exposed to the browser.

## Features
- Live web search through Brave Search API
- File-type filters that add search operators
- Result cards with source domain and best-effort file-type classification
- Distinguishes likely direct file URLs from ordinary source pages
- Responsive phone/desktop layout
- Basic input validation and API error handling

## Important limitations
- A file extension is only a clue. A result marked "Likely direct file URL" is not guaranteed to download or be safe.
- Some filters may return fewer or no results because the search provider may not index the file directly.
- The app does not scan files for malware, bypass paywalls, or host copyrighted content.
- Search API pricing and terms can change. Check the provider's current dashboard and terms before public launch.

## 1. Create a Brave Search API key
1. Visit https://api-dashboard.search.brave.com/
2. Create an account and enable the Search API.
3. Copy the API key. Do not paste it into `public/index.html` or commit it to GitHub.

Current published Search API pricing at the time this starter was prepared: $5 per 1,000 requests, with $5 in monthly credits advertised. Check the official pricing page for current terms: https://api-dashboard.search.brave.com/documentation/pricing

## 2. Deploy on Vercel (recommended first route)
1. Create a GitHub repository and upload these project files.
2. Import the repository at https://vercel.com/new
3. In Vercel project Settings → Environment Variables, add:
   - Name: `BRAVE_API_KEY`
   - Value: your Brave API key
   - Environment: Production (and Preview if needed)
4. Redeploy the project after setting the variable.
5. Open the Vercel URL and search for a known query, e.g. `Class 11 physics notes pdf`.

No database is needed for this version.

## 3. Local development (computer)
Requires Node.js and a Vercel account/CLI:
1. Install Node.js from https://nodejs.org/
2. Install Vercel CLI: `npm install -g vercel`
3. In the project directory, run `vercel login`
4. Add a local `.env` file containing `BRAVE_API_KEY=your_key_here` (never commit `.env`)
5. Run `vercel dev`
6. Open the local URL printed by Vercel.

## 4. Basic test checklist
- Search `class 11 physics formula sheet pdf`; PDF filter should add `filetype:pdf`.
- Search `open source image editor`; Everything should return ordinary web results.
- Switch file-type filters and confirm a new request runs.
- Submit an empty query; the browser should prevent it.
- Test a nonsense query; the app should show an empty state rather than crash.
- Temporarily remove the environment variable in a private preview to verify a clear configuration error.
- Test on phone and computer.
- Click result links and verify they open the expected publisher/source.
- Check Vercel function logs if the API returns an error.

## 5. Before public launch
- Set spending/usage alerts in the search API dashboard if available.
- Keep the API key server-side and rotate it if it leaks.
- Add rate limiting or another abuse control before sharing widely; otherwise strangers may consume your API quota.
- Add a privacy notice explaining that search terms are sent to the search provider.
- Respect publisher copyright, robots/terms, and download restrictions.

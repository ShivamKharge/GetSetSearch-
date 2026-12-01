# GetSetSearch

Minimal multi-library search engine aggregating keyless open archives (Internet Archive, Open Library, Project Gutenberg, OpenAlex, Wikimedia Commons, and GitHub).

## Folder Structure
- `public/index.html` — Minimal frontend UI with smooth transitions
- `server.js` — Node.js + Express backend querying all 6 open APIs in parallel
- `package.json` — Dependencies and start scripts

## Run Locally
```bash
npm install
npm start
```
Then open `http://localhost:3000`.

## Deploy to Render
1. Upload this folder to a GitHub repository.
2. Create a new **Web Service** on Render connected to that repo.
3. Set **Build Command** to `npm install` and **Start Command** to `npm start`.

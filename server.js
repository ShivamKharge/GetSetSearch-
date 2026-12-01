import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

const ALLOWED_TYPES = new Set([
  "all", "pdf", "images", "video", "audio", "software", "archives", "documents"
]);

function isDirectUrl(url) {
  return /\.(pdf|epub|mobi|zip|rar|7z|tar|gz|exe|dmg|apk|mp3|wav|ogg|flac|mp4|mkv|webm|jpg|jpeg|png|svg|gif|docx|xlsx|pptx|txt|csv)(\?.*)?$/i.test(url);
}
function truncateText(text, max = 180) {
  const clean = String(text || "").replace(/<[^>]*>?/gm, "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max).trim()}…` : clean;
}


// 1. Internet Archive (All media & files)
async function searchInternetArchive(q, type, signal) {
  const typeMap = {
    all: "",
    pdf: " AND format:(Text PDF OR Additional Text PDF)",
    images: " AND mediatype:image",
    video: " AND mediatype:movies",
    audio: " AND mediatype:audio",
    software: " AND mediatype:software",
    archives: " AND format:(ZIP OR RAR OR 7z OR GZIP)",
    documents: " AND mediatype:texts"
  };
  const query = `(${q})${typeMap[type] || ""}`;
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(query)}&fl[]=identifier,title,description,mediatype,format&rows=10&page=1&output=json`;

  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = await res.json();

  return (data.response?.docs || []).map((doc) => {
    const title = Array.isArray(doc.title) ? doc.title[0] : (doc.title || doc.identifier);
    const descRaw = Array.isArray(doc.description) ? doc.description[0] : (doc.description || "");
    const cleanDesc = descRaw.replace(/<[^>]*>?/gm, "").trim();
    const shortDesc = cleanDesc.length > 200 ? `${cleanDesc.slice(0, 200)}…` : cleanDesc;
    const formats = Array.isArray(doc.format) ? doc.format : (doc.format ? [doc.format] : []);

    return {
      title,
      url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
      domain: "archive.org",
      sourceName: "Internet Archive",
      fileType: type !== "all" ? type.toUpperCase() : (formats[0] || doc.mediatype || "Archive").toUpperCase(),
      direct: false,
      description: shortDesc || `Archived ${doc.mediatype || "resource"} available for download.`
    };
  });
}

// 2. Open Library (Books & Documents)
async function searchOpenLibrary(q, type, signal) {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=8`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = await res.json();

  return (data.docs || []).map((book) => {
    const year = book.first_publish_year ? ` (${book.first_publish_year})` : "";
    const authors = book.author_name ? ` — ${book.author_name.slice(0, 2).join(", ")}` : "";
    return {
      title: `${book.title}${year}${authors}`,
      url: book.key ? `https://openlibrary.org${book.key}` : `https://openlibrary.org/search?q=${encodeURIComponent(q)}`,
      domain: "openlibrary.org",
      sourceName: "Open Library",
      fileType: type === "pdf" ? "PDF / BOOK" : "BOOK",
      direct: false,
      description: book.subject ? `Subjects: ${book.subject.slice(0, 5).join(", ")}.` : "Digital library catalog record."
    };
  });
}

// 3. Gutendex / Project Gutenberg (Direct Public-Domain eBooks)
async function searchGutendex(q, signal) {
  const url = `https://gutendex.com/books/?search=${encodeURIComponent(q)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = await res.json();

  return (data.results || []).slice(0, 8).map((book) => {
    const formats = book.formats || {};
    const fileUrl = formats["application/epub+zip"] || formats["text/plain; charset=utf-8"] || `https://www.gutenberg.org/ebooks/${book.id}`;
    const authors = (book.authors || []).map((a) => a.name).join(", ");
    const ext = formats["application/epub+zip"] ? "EPUB" : (formats["text/plain; charset=utf-8"] ? "TXT" : "EBOOK");

    return {
      title: authors ? `${book.title} — ${authors}` : book.title,
      url: fileUrl,
      domain: "gutenberg.org",
      sourceName: "Project Gutenberg",
      fileType: ext,
      direct: isDirectUrl(fileUrl),
      description: `Public domain edition (${(book.download_count || 0).toLocaleString()} downloads).`
    };
  });
}

// 4. OpenAlex (Scholarly Papers & Direct OA PDFs)
async function searchOpenAlex(q, signal) {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=8`;
  const res = await fetch(url, {
    signal,
    headers: { "User-Agent": "GetSetSearch/1.0 (mailto:contact@getsetsearch.app)" }
  });
  if (!res.ok) return [];
  const data = await res.json();

  return (data.results || []).map((work) => {
    const targetUrl = work.primary_location?.pdf_url || work.open_access?.oa_url || work.id;
    let domain = "openalex.org";
    try { domain = new URL(targetUrl).hostname.replace(/^www\./, ""); } catch {}
    const year = work.publication_year ? ` (${work.publication_year})` : "";
    const authors = (work.authorships || []).slice(0, 2).map((a) => a.author?.display_name).filter(Boolean).join(", ");
    const direct = Boolean(work.primary_location?.pdf_url || isDirectUrl(targetUrl));

    return {
      title: `${work.title || "Research Publication"}${year}`,
      url: targetUrl,
      domain,
      sourceName: "OpenAlex",
      fileType: direct ? "PDF" : "PAPER",
      direct,
      description: `${authors ? `By ${authors}. ` : ""}Cited by ${work.cited_by_count || 0} works.`
    };
  });
}

// 5. Wikimedia Commons (Open Media, Images, Audio, Video, Docs)
async function searchWikimedia(q, type, signal) {
  const prefixMap = {
    images: "filetype:bitmap|drawing ",
    audio: "filetype:audio ",
    video: "filetype:video ",
    pdf: "filetype:office ",
    documents: "filetype:office ",
    all: ""
  };
  const searchQuery = `${prefixMap[type] || ""}${q}`;
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(searchQuery)}&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url|size|mime&format=json`;

  const res = await fetch(url, {
    signal,
    headers: { "User-Agent": "GetSetSearch/1.0 (https://getsetsearch.app)" }
  });
  if (!res.ok) return [];
  const data = await res.json();
  const pages = Object.values(data.query?.pages || {});

  return pages.map((page) => {
    const info = page.imageinfo?.[0] || {};
    const fileUrl = info.url || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`;
    const cleanName = page.title.replace(/^File:/i, "");
    const ext = (cleanName.split(".").pop() || "FILE").toUpperCase();
    const sizeText = info.size ? `${Math.round(info.size / 1024)} KB` : "";

    return {
      title: cleanName,
      url: fileUrl,
      domain: "wikimedia.org",
      sourceName: "Wikimedia Commons",
      fileType: ext,
      direct: isDirectUrl(fileUrl),
      description: `Open media asset${sizeText ? ` (${sizeText})` : ""}${info.mime ? ` · ${info.mime}` : ""}.`
    };
  });
}

// 6. GitHub Public Repositories (Software & Source ZIPs)
async function searchGitHub(q, type, signal) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per-page=8`;
  const res = await fetch(url, {
    signal,
    headers: {
      "Accept": "application/vnd.github+json",
      "User-Agent": "GetSetSearch/1.0"
    }
  });
  if (!res.ok) return [];
  const data = await res.json();

  return (data.items || []).map((repo) => {
    const zipUrl = `https://github.com/${repo.full_name}/archive/refs/heads/${repo.default_branch || "main"}.zip`;
    const isArchive = type === "archives";
    return {
      title: repo.full_name,
      url: isArchive ? zipUrl : repo.html_url,
      domain: "github.com",
      sourceName: "GitHub",
      fileType: isArchive ? "ZIP" : (repo.language || "REPO").toUpperCase(),
      direct: isArchive,
          description: `${truncateText(repo.description || "Open-source repository.", 160)} ★ ${repo.stargazers_count.toLocaleString()} stars.`};
    
  });
}

function interleave(buckets) {
  const merged = [];
  const seen = new Set();
  const max = Math.max(...buckets.map((b) => b.length), 0);

  for (let i = 0; i < max; i++) {
    for (const bucket of buckets) {
      if (i < bucket.length) {
        const item = bucket[i];
        if (!seen.has(item.url)) {
          seen.add(item.url);
          merged.push(item);
        }
      }
    }
  }
  return merged;
}

app.use(express.static(path.join(__dirname, "public")));

app.get("/api/search", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  const q = String(req.query.q || "").trim().slice(0, 300);
  const type = String(req.query.type || "all").toLowerCase();

  if (!q) return res.status(400).json({ error: "Enter a search query." });
  if (!ALLOWED_TYPES.has(type)) return res.status(400).json({ error: "Unsupported filter type." });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const tasks = [searchInternetArchive(q, type, controller.signal)];

    if (["all", "pdf", "documents"].includes(type)) {
      tasks.push(searchOpenLibrary(q, type, controller.signal));
      tasks.push(searchGutendex(q, controller.signal));
      tasks.push(searchOpenAlex(q, controller.signal));
    }

    if (["all", "images", "audio", "video", "pdf", "documents"].includes(type)) {
      tasks.push(searchWikimedia(q, type, controller.signal));
    }

    if (["all", "software", "archives"].includes(type)) {
      tasks.push(searchGitHub(q, type, controller.signal));
    }

    const settled = await Promise.allSettled(tasks);
    const buckets = settled
      .filter((r) => r.status === "fulfilled" && Array.isArray(r.value))
      .map((r) => r.value);

    const results = interleave(buckets);

    return res.status(200).json({
      query: q,
      type,
      count: results.length,
      results
    });
  } catch {
    return res.status(502).json({ error: "Search providers took too long to respond. Try again." });
  } finally {
    clearTimeout(timeout);
  }
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`GetSetSearch running at http://localhost:${PORT}`);
});

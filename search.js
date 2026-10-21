const ALLOWED_TYPES = new Set([
  "all", "pdf", "images", "video", "audio", "software", "archives", "documents"
]);

const TYPE_HINTS = {
  pdf: "filetype:pdf",
  images: "(filetype:png OR filetype:jpg OR filetype:jpeg OR filetype:webp OR filetype:gif)",
  video: "(filetype:mp4 OR filetype:webm OR filetype:mkv)",
  audio: "(filetype:mp3 OR filetype:wav OR filetype:flac OR filetype:m4a)",
  software: "(filetype:exe OR filetype:msi OR filetype:dmg OR filetype:apk OR filetype:deb)",
  archives: "(filetype:zip OR filetype:7z OR filetype:rar OR filetype:tar OR filetype:gz)",
  documents: "(filetype:doc OR filetype:docx OR filetype:ppt OR filetype:pptx OR filetype:xls OR filetype:xlsx OR filetype:txt OR filetype:rtf)"
};

function classify(url, title = "") {
  let path = "";
  try { path = new URL(url).pathname.toLowerCase(); } catch {}
  const text = `${path} ${title.toLowerCase()}`;
  if (/\.pdf(?:$|[?#])/.test(url.toLowerCase())) return "PDF";
  if (/\.(png|jpe?g|gif|webp|svg|bmp|tiff?)(?:$|[?#])/.test(url.toLowerCase())) return "Image file";
  if (/\.(mp4|webm|mkv|mov|avi)(?:$|[?#])/.test(url.toLowerCase())) return "Video file";
  if (/\.(mp3|wav|flac|m4a|ogg|aac)(?:$|[?#])/.test(url.toLowerCase())) return "Audio file";
  if (/\.(zip|7z|rar|tar|gz|bz2)(?:$|[?#])/.test(url.toLowerCase())) return "Archive";
  if (/\.(exe|msi|dmg|apk|deb|rpm|pkg)(?:$|[?#])/.test(url.toLowerCase())) return "Software file";
  if (/\.(doc|docx|ppt|pptx|xls|xlsx|odt|ods|odp|rtf|txt|csv)(?:$|[?#])/.test(url.toLowerCase())) return "Document";
  if (/\b(pdf|ebook|whitepaper)\b/.test(text)) return "Possible document";
  return "Source page";
}

function isLikelyDirect(url) {
  try {
    const path = new URL(url).pathname.toLowerCase();
    return /\.(pdf|png|jpe?g|gif|webp|svg|bmp|tiff?|mp4|webm|mkv|mov|avi|mp3|wav|flac|m4a|ogg|aac|zip|7z|rar|tar|gz|bz2|exe|msi|dmg|apk|deb|rpm|pkg|docx?|pptx?|xlsx?|odt|ods|odp|rtf|txt|csv)$/.test(path);
  } catch { return false; }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Use GET for searches." });
  }

  const q = String(req.query.q || "").trim().slice(0, 300);
  const type = String(req.query.type || "all").toLowerCase();
  if (!q) return res.status(400).json({ error: "Enter something to search for." });
  if (!ALLOWED_TYPES.has(type)) return res.status(400).json({ error: "Unsupported file type filter." });

  const apiKey = process.env.BRAVE_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "Search is not configured yet. Add BRAVE_API_KEY to your deployment's environment variables."
    });
  }

  const searchQuery = type === "all" ? q : `${q} ${TYPE_HINTS[type]}`;
  const params = new URLSearchParams({
    q: searchQuery,
    count: "20",
    country: "IN",
    search_lang: "en",
    safesearch: "moderate",
    spellcheck: "true"
  });

  try {
    const response = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
      headers: {
        "Accept": "application/json",
        "X-Subscription-Token": apiKey
      }
    });

    if (!response.ok) {
      const status = response.status;
      if (status === 401 || status === 403) {
        return res.status(502).json({ error: "The search provider rejected the API key. Check BRAVE_API_KEY and its plan." });
      }
      if (status === 429) return res.status(429).json({ error: "Search rate limit reached. Wait a little and try again." });
      return res.status(502).json({ error: `Search provider returned status ${status}. Try again later.` });
    }

    const data = await response.json();
    const raw = data.web?.results || [];
    const results = raw.map((item) => {
      const url = item.url || "";
      let domain = "";
      try { domain = new URL(url).hostname.replace(/^www\./, ""); } catch {}
      const fileType = classify(url, item.title || "");
      const direct = isLikelyDirect(url);
      return {
        title: item.title || "Untitled result",
        url,
        domain,
        description: item.description || "",
        fileType,
        direct,
        pageAge: item.page_age || null
      };
    });

    return res.status(200).json({
      query: q,
      type,
      count: results.length,
      results,
      note: "File type and direct-file labels are inferred from result URLs and metadata; they are not malware scans or guarantees that a link will download."
    });
  } catch {
    return res.status(502).json({ error: "Could not reach the search provider. Check the deployment logs and try again." });
  }
}

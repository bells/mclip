import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// The key doubles as the name and the content of public/<key>.txt.
const KEY = "5aec03b05553ce911a9b98c06ea2cd79";
const HOST = "www.mclip.cn";
const ENDPOINT = "https://api.indexnow.org/indexnow";
const KEY_URL = `https://${HOST}/${KEY}.txt`;
const SITEMAP = new URL("../dist/sitemap.xml", import.meta.url);

const STATUS_NOTES = {
  200: "URLs submitted",
  202: "URLs received; key validation pending",
  400: "invalid request",
  403: "key file invalid or unreachable",
  422: "URLs do not belong to the host or key does not match",
  429: "too many requests",
};

export function parseSitemapUrls(sitemap) {
  return [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
}

async function fetchText(url, init) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  return { status: response.status, text: await response.text() };
}

async function main() {
  // The sitemap is small, so every URL is submitted; send only changed URLs once it grows.
  const urlList = parseSitemapUrls(await readFile(SITEMAP, "utf8"));
  if (urlList.length === 0) {
    throw new Error(`No URLs in ${fileURLToPath(SITEMAP)}. Run "pnpm run site:build" first.`);
  }

  // Search engines validate the live key file while handling the ping, so it must be deployed first.
  const liveKey = await fetchText(KEY_URL);
  if (liveKey.status !== 200 || liveKey.text.trim() !== KEY) {
    throw new Error(
      `Key file is not live yet (HTTP ${liveKey.status} at ${KEY_URL}). Deploy the site first.`,
    );
  }

  const response = await fetchText(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key: KEY, urlList }),
  });
  console.log(
    `IndexNow HTTP ${response.status}: ${STATUS_NOTES[response.status] ?? "unexpected status"} (${urlList.length} URLs)`,
  );
  if (response.status !== 200 && response.status !== 202) {
    throw new Error("IndexNow submission failed.");
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

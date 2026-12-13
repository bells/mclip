import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { localizedPath, localizedPaths } from "../src/i18n/locales.ts";
import { parseSitemapUrls } from "../scripts/indexnow.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Chinese, English, and Japanese homepages expose the core product promise", async () => {
  const zh = await read("src/pages/zh/index.astro");
  const en = await read("src/pages/index.astro");
  const ja = await read("src/pages/ja/index.astro");

  assert.match(zh, /轻量、本地优先/);
  assert.match(zh, /macOS、Windows 和 Linux/);
  assert.match(zh, /下载 MClip/);
  assert.match(zh, /Linux x86_64 预览版/);
  assert.match(en, /Lightweight, local-first/);
  assert.match(en, /macOS, Windows, and Linux/);
  assert.match(en, /Download MClip/);
  assert.match(en, /Linux x86_64 preview/);
  assert.match(ja, /軽量でローカルファースト/);
  assert.match(ja, /macOS、Windows、Linux/);
  assert.match(ja, /MClip をダウンロード/);
  assert.match(ja, /Linux x86_64 プレビュー/);
});

test("site describes v1.0.0 and links installers through the public release version", async () => {
  const zh = await read("src/pages/zh/index.astro");
  const en = await read("src/pages/index.astro");
  const zhChangelog = await read("src/pages/zh/changelog.astro");
  const enChangelog = await read("src/pages/changelog.astro");
  const ja = await read("src/pages/ja/index.astro");
  const jaChangelog = await read("src/pages/ja/changelog.astro");
  const layout = await read("src/layouts/SiteLayout.astro");
  const releases = await read("src/releases.ts");
  const installGuide = await read("src/components/InstallGuide.astro");
  const llms = await read("public/llms.txt");

  for (const page of [zh, en, ja]) {
    assert.match(page, /isSiteVersionPublished \? undefined/);
    assert.match(page, /desktopDownloads\.macDmg/);
    assert.match(page, /desktopDownloads\.windowsExe/);
    assert.match(page, /desktopDownloads\.windowsMsi/);
    assert.match(page, /desktopDownloads\.linuxDeb/);
    assert.match(page, /desktopDownloads\.linuxAppImage/);
    assert.doesNotMatch(page, /releases\/download\//);
  }
  for (const changelog of [zhChangelog, enChangelog, jaChangelog]) {
    assert.match(changelog, /id="v1\.0\.0"[\s\S]*?type:text[\s\S]*?is:pinned/);
    assert.match(changelog, /mclip-cli get --latest --kind text --raw/);
  }
  assert.match(releases, /isSiteVersionPublished = siteVersion === publicReleaseVersion/);
  assert.match(releases, /publicReleaseVersion\.startsWith\("0\."\) \? "mclip" : "MClip"/);
  assert.match(releases, /\/download\/v\$\{publicReleaseVersion\}\/\$\{desktopArtifactName\}_\$\{publicReleaseVersion\}/);
  assert.match(installGuide, /href=\{publicReleaseUrl\}/);
  assert.match(zhChangelog, /0\.1\.1/);
  assert.match(zhChangelog, /0\.2\.0 · 2026-09-19 正式发布/);
  assert.match(zhChangelog, /公开 Release 包含 macOS ARM64 DMG/);
  assert.match(zhChangelog, /Tailwind CSS 4/);
  assert.match(zhChangelog, /更快、更清晰的完整核心体验/);
  assert.match(zhChangelog, /托盘就绪中位数提升 51\.3%/);
  assert.match(zhChangelog, /SHA-256/);
  assert.match(enChangelog, /0\.1\.1/);
  assert.match(enChangelog, /0\.2\.0 · Released September 19, 2026/);
  assert.match(enChangelog, /public Release includes a macOS ARM64 DMG/);
  assert.match(enChangelog, /System\/Light\/Dark/);
  assert.match(enChangelog, /A faster, clearer complete core experience/);
  assert.match(enChangelog, /tray-ready median improved 51\.3%/);
  assert.match(ja, /Windows では Git Bash/);
  assert.match(ja, /既定で 10 件、履歴設定で 5〜20 件/);
  assert.match(jaChangelog, /0\.1\.1/);
  assert.match(jaChangelog, /0\.2\.0 · 2026 年 9 月 19 日正式公開/);
  assert.match(jaChangelog, /Tailwind CSS 4/);
  assert.match(jaChangelog, /SHA-256/);
  assert.match(jaChangelog, /Windows 実機の証拠ではありません/);
  assert.match(layout, /softwareVersion: siteVersion/);
  assert.match(layout, /isSiteVersionPublished && \{\s*downloadUrl: publicReleaseUrl/);
  assert.match(layout, /Linux x86_64 \(preview\)/);
  assert.match(llms, /Documented source version: 1\.0\.0/);
  assert.match(llms, /Linux x86_64 DEB\/AppImage/);
  assert.match(llms, /independent detail window/);
  assert.match(zh, /Windows CLI 用户请在 Git Bash/);
  assert.match(zh, /SHA-256 校验资产/);
  assert.match(en, /Windows CLI users should run it from Git Bash/);
  assert.match(en, /SHA-256 companion/);
  assert.match(llms, /On Windows, run the shell installer from Git Bash/);
  assert.match(llms, /preserves an existing CLI on verification failure/);
  assert.match(zh, /置顶上限默认为 10 条.*5–20/);
  assert.match(en, /pin limit defaults to 10, adjustable from 5 to 20/);
  assert.match(llms, /mclip-cli list --pinned --json/);
  assert.match(llms, /--keep-pinned/);
  for (const page of [zh, en, ja]) assert.match(page, /list --json --with-meta/);
  assert.match(llms, /pinnedCount, maxPinnedItems/);
});

test("site includes trust, installation, and FAQ content", async () => {
  const zh = await read("src/pages/zh/index.astro");
  const en = await read("src/pages/index.astro");
  const ja = await read("src/pages/ja/index.astro");

  assert.match(zh, /只保存在本机/);
  assert.match(zh, /macOS 首次打开提示/);
  assert.match(zh, /Windows SmartScreen/);
  assert.match(en, /stays on your computer/);
  assert.match(en, /macOS says the app is damaged/);
  assert.match(en, /Windows SmartScreen/);
  assert.match(ja, /このコンピューターだけに保存/);
  assert.match(ja, /macOS でアプリが破損/);
  assert.match(ja, /Windows SmartScreen/);
});

test("multilingual privacy copy states masking and source-exclusion limits", async () => {
  const zh = await read("src/pages/zh/index.astro");
  const en = await read("src/pages/index.astro");
  const zhChangelog = await read("src/pages/zh/changelog.astro");
  const enChangelog = await read("src/pages/changelog.astro");
  const llms = await read("public/llms.txt");
  const ja = await read("src/pages/ja/index.astro");
  const jaChangelog = await read("src/pages/ja/changelog.astro");

  assert.match(zh, /遮罩不是静态加密/);
  assert.match(zh, /纯 Wayland 当前无法执行来源应用排除/);
  assert.match(en, /masking is not encryption at rest/i);
  assert.match(en, /unavailable on pure Wayland/);
  assert.match(zhChangelog, /可能误报或漏报/);
  assert.match(zhChangelog, /本地明文/);
  assert.match(enChangelog, /false positives or false negatives/);
  assert.match(enChangelog, /local plaintext/);
  assert.match(ja, /マスクは保存時の暗号化ではなく/);
  assert.match(ja, /純粋な Wayland ではコピー元アプリの除外を現在利用できません/);
  assert.match(jaChangelog, /誤検出や見落とし/);
  assert.match(jaChangelog, /ローカルに平文/);
  assert.match(llms, /--reveal-secrets/);
  assert.match(llms, /Agent JSON uses schema version 2/);
  assert.match(llms, /local history store retains original text in plaintext/);
  assert.match(llms, /pure Wayland source exclusion is currently unavailable/);
});

test("root path renders the English homepage while legacy /en routes redirect permanently", async () => {
  const config = JSON.parse(await read("vercel.json"));
  const redirects = config.redirects ?? [];
  const englishHome = await read("src/pages/index.astro");
  const englishChangelog = await read("src/pages/changelog.astro");

  assert.match(englishHome, /lang="en"\s+path="\/"/);
  assert.match(englishChangelog, /lang="en"\s+path="\/changelog\/"/);
  assert.deepEqual(redirects, [
    { source: "/en", destination: "/", permanent: true },
    { source: "/en/", destination: "/", permanent: true },
    { source: "/en/changelog", destination: "/changelog/", permanent: true },
    { source: "/en/changelog/", destination: "/changelog/", permanent: true },
  ]);
  await assert.rejects(read("src/pages/en/index.astro"), { code: "ENOENT" });
});

test("English is the unprefixed default route while zh and ja keep their prefixes", async () => {
  assert.deepEqual(localizedPaths("/"), { zh: "/zh/", en: "/", ja: "/ja/" });
  assert.deepEqual(localizedPaths("/changelog/"), {
    zh: "/zh/changelog/",
    en: "/changelog/",
    ja: "/ja/changelog/",
  });
  assert.equal(localizedPath("en", "/zh/changelog/"), "/changelog/");
  assert.equal(localizedPath("zh", "/"), "/zh/");
});

test("site describes file history as restorable files, not path-only text", async () => {
  const zh = await read("src/pages/zh/index.astro");
  const en = await read("src/pages/index.astro");
  const zhChangelog = await read("src/pages/zh/changelog.astro");
  const enChangelog = await read("src/pages/changelog.astro");
  const ja = await read("src/pages/ja/index.astro");

  assert.match(zh, /系统文件列表/);
  assert.match(zh, /完整绝对路径/);
  assert.doesNotMatch(zh, /文件路径/);
  assert.match(en, /system file list/);
  assert.match(en, /full absolute path/);
  assert.doesNotMatch(en, /file-path|file paths/);
  assert.match(zhChangelog, /文件保存与回填/);
  assert.match(enChangelog, /file history with file restore/);
  assert.match(ja, /システムのファイル一覧として復元/);
  assert.match(ja, /完全な絶対パス/);
  assert.doesNotMatch(ja, /パス文字列として復元/);
});

test("site introduces AI Agent and mclip-cli workflows", async () => {
  const hero = await read("src/components/Hero.astro");
  const zh = await read("src/pages/zh/index.astro");
  const en = await read("src/pages/index.astro");
  const llms = await read("public/llms.txt");
  const ja = await read("src/pages/ja/index.astro");

  assert.match(hero, /#agents/);
  assert.match(zh, /AI Agent 与 CLI/);
  assert.match(zh, /Codex、Claude Code、Cursor、Cline/);
  assert.match(zh, /curl -fsSL https:\/\/www\.mclip\.cn\/install\.sh \| sh/);
  assert.match(zh, /Agent 模式/);
  assert.match(zh, /mclip-cli agent --last 5 --json/);
  assert.match(zh, /mclip-cli list --limit 5 --json/);
  assert.match(zh, /mclip-cli context --last 3 --format markdown/);
  assert.match(en, /AI Agent and CLI/);
  assert.match(en, /Codex, Claude Code, Cursor, and Cline/);
  assert.match(en, /Agent Mode/);
  assert.match(en, /mclip-cli list --limit 5 --json/);
  assert.match(zh, /mclip-cli add/);
  assert.match(en, /mclip-cli copy --index 1/);
  assert.match(zh, /mclip-cli transform json-prettify/);
  assert.match(en, /mclip-cli transform json-prettify/);
  assert.match(zh, /pipeline clipboard text/);
  assert.match(en, /pipeline clipboard text/);
  assert.match(ja, /AI Agent と CLI/);
  assert.match(ja, /CLI のヘルプと出力は引き続き英語/);
  assert.match(ja, /mclip-cli agent --last 5 --json/);
  assert.match(ja, /mclip-cli transform json-prettify/);
  assert.match(llms, /mclip-cli agent --last 5 --json/);
  assert.match(llms, /command capability map/);
  assert.match(llms, /mclip-cli clear --yes/);
  assert.match(llms, /content-only stdout/);
  assert.match(llms, /1 MiB input and 4 MiB output/);
  assert.match(llms, /mclip-cli/);
  assert.match(llms, /https:\/\/www\.mclip\.cn\/install\.sh/);
  assert.match(llms, /MCLIP_VERSION/);
  assert.match(llms, /missing\/outdated\/unknown\/current\/newer/);
});

test("shared SEO metadata declares three localized routes and social image", async () => {
  const config = await read("astro.config.mjs");
  const layout = await read("src/layouts/SiteLayout.astro");
  const locales = await read("src/i18n/locales.ts");
  const languageNav = await read("src/components/LanguageNav.astro");

  assert.match(config, /site: "https:\/\/www\.mclip\.cn"/);
  assert.match(layout, /https:\/\/www\.mclip\.cn/);
  assert.match(layout, /hreflang/);
  assert.match(layout, /localizedPaths\(path\)/);
  assert.match(layout, /hreflang="x-default" href=\{alternateUrls\.en\}/);
  assert.match(layout, /og:locale:alternate/);
  assert.match(locales, /SITE_LOCALE_LIST = \["zh", "en", "ja"\]/);
  assert.match(locales, /htmlLang: "ja"/);
  assert.match(locales, /ogLocale: "ja_JP"/);
  assert.match(languageNav, /aria-current=\{locale === lang \? "page"/);
  assert.match(languageNav, /localizedPaths\(path\)/);
  assert.match(layout, /og:image/);
  assert.match(layout, /og:image:alt/);
  assert.match(layout, /twitter:card/);
  assert.match(layout, /twitter:url/);
  assert.match(layout, /<meta name="baidu-site-verification" content="[^"]+" \/>/);
  assert.match(layout, /<meta name="bytedance-verification-code" content="[^"]+" \/>/);
});

test("layout exposes structured data for search and AI summaries", async () => {
  const layout = await read("src/layouts/SiteLayout.astro");
  const zh = await read("src/pages/zh/index.astro");
  const en = await read("src/pages/index.astro");
  const ja = await read("src/pages/ja/index.astro");

  assert.match(layout, /application\/ld\+json/);
  assert.match(layout, /@graph/);
  assert.match(layout, /WebSite/);
  assert.match(layout, /WebPage/);
  assert.match(layout, /Organization/);
  assert.match(layout, /SoftwareApplication/);
  assert.doesNotMatch(layout, /VideoObject|demo-video|\/videos\//);
  assert.match(layout, /productScreenshot\(lang, true\)/);
  assert.match(layout, /FAQPage/);
  assert.match(layout, /installUrl/);
  assert.match(layout, /AI Agent clipboard context/);
  assert.match(layout, /releaseNotes: .+localizedPath\(lang, "\/changelog\/"\)/);
  assert.match(zh, /faqItems=\{faqItems\}/);
  assert.match(en, /faqItems=\{faqItems\}/);
  assert.match(ja, /faqItems=\{faqItems\}/);
  assert.match(layout, /SITE_LOCALE_LIST\.map/);
  assert.match(layout, /screenshot: .*productScreenshot\(lang\)/);
});

test("public SEO files expose crawl and sitemap hints", async () => {
  const robots = await read("public/robots.txt");
  const sitemap = await read("public/sitemap.xml");

  assert.match(robots, /User-agent: \*/);
  assert.match(robots, /Allow: \//);
  assert.match(robots, /User-agent: OAI-SearchBot/);
  assert.match(robots, /User-agent: ChatGPT-User/);
  assert.match(robots, /User-agent: GPTBot/);
  assert.match(robots, /User-agent: PerplexityBot/);
  assert.match(robots, /User-agent: ClaudeBot/);
  assert.match(robots, /User-agent: Claude-SearchBot/);
  assert.match(robots, /User-agent: Googlebot/);
  assert.match(robots, /User-agent: Bingbot/);
  assert.match(robots, /User-agent: Baiduspider/);
  assert.match(robots, /Sitemap: https:\/\/www\.mclip\.cn\/sitemap\.xml/);
  assert.match(sitemap, /<loc>https:\/\/www\.mclip\.cn\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/www\.mclip\.cn\/zh\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/www\.mclip\.cn\/ja\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/www\.mclip\.cn\/changelog\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/www\.mclip\.cn\/zh\/changelog\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/www\.mclip\.cn\/ja\/changelog\/<\/loc>/);
  assert.match(sitemap, /hreflang="en" href="https:\/\/www\.mclip\.cn\/"/);
  assert.match(sitemap, /hreflang="ja" href="https:\/\/www\.mclip\.cn\/ja\/"/);
  assert.match(sitemap, /hreflang="x-default" href="https:\/\/www\.mclip\.cn\/"/);
  assert.match(sitemap, /hreflang="x-default" href="https:\/\/www\.mclip\.cn\/changelog\/"/);
  assert.doesNotMatch(sitemap, /mclip\.cn\/en\//);
});

test("public AI discovery file describes canonical mclip facts", async () => {
  const llms = await read("public/llms.txt");

  assert.match(llms, /# MClip/);
  assert.match(llms, /Default homepage: https:\/\/www\.mclip\.cn\/$/m);
  assert.match(llms, /English homepage: https:\/\/www\.mclip\.cn\/$/m);
  assert.match(llms, /English changelog: https:\/\/www\.mclip\.cn\/changelog\//);
  assert.match(llms, /https:\/\/www\.mclip\.cn\/zh\//);
  assert.match(llms, /https:\/\/www\.mclip\.cn\/ja\//);
  assert.match(llms, /https:\/\/github\.com\/bells\/mclip\/releases/);
  assert.match(llms, /local-first clipboard history/);
  assert.match(llms, /中文摘要/);
  assert.match(llms, /日本語の概要/);
  assert.match(llms, /Chinese, English, and Japanese/);
  assert.match(llms, /mclip-cli command names, help, and output remain English-first/);
  assert.match(llms, /macOS and Windows/);
  assert.match(llms, /does not upload clipboard contents/);
  assert.match(llms, /Do not claim that MClip has cloud sync/);
});

test("footer exposes the AI-readable llms.txt file", async () => {
  const footer = await read("src/components/SiteFooter.astro");

  assert.match(footer, /href="\/llms\.txt"/);
});

test("IndexNow key file matches the submission script and covers every sitemap URL", async () => {
  const script = await read("scripts/indexnow.mjs");
  const sitemap = await read("public/sitemap.xml");
  const [, key] = script.match(/const KEY = "([^"]+)";/) ?? [];
  const urls = parseSitemapUrls(sitemap);

  assert.match(key ?? "", /^[a-zA-Z0-9-]{8,128}$/);
  assert.equal(await read(`public/${key}.txt`), key);
  assert.match(script, /const HOST = "www\.mclip\.cn";/);
  assert.match(script, /https:\/\/api\.indexnow\.org\/indexnow/);
  assert.equal(urls.length, sitemap.match(/<loc>/g).length);
  assert.ok(urls.every((url) => url.startsWith("https://www.mclip.cn/")));
});

test("public install script mirrors the root mclip-cli installer", async () => {
  const rootInstaller = await read("../install.sh");
  const publicInstaller = await read("public/install.sh");

  assert.equal(publicInstaller, rootInstaller);
  assert.match(publicInstaller, /BIN_NAME="mclip-cli"/);
  assert.match(publicInstaller, /https:\/\/github\.com\/bells\/mclip\.git/);
});

test("layout bundles the site stylesheet through Astro", async () => {
  const layout = await read("src/layouts/SiteLayout.astro");

  assert.match(layout, /import "\.\.\/styles\/global\.css";/);
  assert.doesNotMatch(layout, /href="\/styles\/global\.css"/);
});

test("v1.0.0 uses localized product and social screenshots without playback", async () => {
  const hero = await read("src/components/Hero.astro");
  const llms = await read("public/llms.txt");
  const releases = await read("src/releases.ts");
  assert.match(releases, /publicReleaseVersion = "1\.0\.0"/);
  assert.match(llms, /Public release: v1\.0\.0, published 2026-12-13/);
  assert.doesNotMatch(llms, /\/videos\//);
  assert.doesNotMatch(hero, /<video|data-demo-toggle|<script/);
  assert.match(hero, /productScreenshot\(lang\)/);
  assert.match(hero, /href=\{screenshot\}/);
  assert.match(hero, /width="1344" height="976" fetchpriority="high"/);
  for (const lang of ["zh", "en", "ja"]) {
    const page = await read(lang === "en" ? "src/pages/index.astro" : `src/pages/${lang}/index.astro`);
    assert.match(page, /SQLite/);
    assert.match(page, /Shift\+Enter/);
    assert.match(page, /mclip-cli get --latest --kind text --json/);
    for (const [suffix, width, height] of [["", 1344, 976], ["-social", 1200, 630]]) {
      const url = new URL(`../public/screenshots/mclip-v1.0.0-${lang}${suffix}.png`, import.meta.url);
      const png = await readFile(url);
      assert.equal(png.subarray(1, 4).toString("ascii"), "PNG");
      assert.equal(png.readUInt32BE(16), width);
      assert.equal(png.readUInt32BE(20), height);
      assert.ok(png.length < 512 * 1024);
    }
  }
});

test("mobile layout wraps long copy and isolates the hero image", async () => {
  const css = await read("src/styles/global.css");

  assert.match(css, /overflow-x:\s*clip;/);
  assert.match(css, /overflow-wrap:\s*anywhere;/);
  assert.match(css, /\.agent-cli-board,[\s\S]*?\{\s*min-width:\s*0;/);
  assert.match(css, /@media\s*\(max-width:\s*620px\)[\s\S]*\.hero-figure\s*{[^}]*overflow:\s*hidden;/);
  assert.match(css, /@media\s*\(max-width:\s*620px\)[\s\S]*\.agent-terminal code\s*{[^}]*white-space:\s*pre-wrap;/);
  assert.match(css, /\.language-nav\s*{[^}]*display:\s*inline-flex;/s);
  assert.match(css, /@media\s*\(max-width:\s*620px\)[\s\S]*\.language-nav\s*{[^}]*flex-basis:\s*100%;/);
});

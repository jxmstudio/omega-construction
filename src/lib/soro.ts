/**
 * Soro (trysoro.com) article feed.
 *
 * Dave writes and schedules blog articles in Soro. Instead of Soro's client-side
 * "Blog Widget", the site reads the same public feed on the server and publishes each
 * article as a normal /blog/<slug> page, which Google can index as part of this site.
 * (Same approach as the Kerepark Lawns & Gardens build.)
 *
 * What this module guarantees about third-party content:
 *  - HTML is rebuilt from an allow-list (no scripts, styles, images, iframes or attributes
 *    other than a checked href), so nothing Soro sends can run in the page.
 *  - Soro's featured images are AI-generated and are never used; a real Omega project
 *    photo is assigned instead (see heroFor).
 */
import { projects, serviceImages } from "@/lib/site";

/**
 * Public embed token from Omega's Soro "Blog Widget" snippet (Soro -> Settings -> Blog Widget).
 * It is public by design (it ships in the widget's script tag). Set SORO_EMBED_TOKEN=off to
 * hide the articles.
 */
export const SORO_TOKEN = process.env.SORO_EMBED_TOKEN || "44409208-abb1-4f3f-8ffe-41800c99a1c1";
export const SORO_EMBED_URL = `https://app.trysoro.com/api/embed/${SORO_TOKEN}`;
/** How often the site asks Soro for new or changed articles (seconds). */
export const SORO_REVALIDATE = 3600;
const MAX_PAGES = 30;

export interface SoroArticle {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  date: Date;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const building = process.env.NEXT_PHASE === "phase-production-build";

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    next: { revalidate: SORO_REVALIDATE },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Soro responded ${res.status} for ${url}`);
  return res.json();
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function parseArticle(raw: unknown): SoroArticle | null {
  if (!isObj(raw)) return null;
  const { id, slug, title, excerpt, isoDate } = raw;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (typeof slug !== "string" || !SLUG.test(slug)) return null;
  if (typeof title !== "string" || title.trim().length < 4) return null;
  const date = new Date(typeof isoDate === "string" ? isoDate : NaN);
  if (Number.isNaN(date.getTime())) return null;
  return {
    id,
    slug,
    title: cleanText(title),
    excerpt: typeof excerpt === "string" ? cleanText(excerpt) : "",
    date,
  };
}

/**
 * Every article in the Soro feed, newest first.
 *
 * If Soro can't be reached during a build, the site builds without its articles and picks them
 * up at the next revalidation. At runtime the error is rethrown so that Next keeps serving the
 * last good page rather than one with the articles missing.
 */
export async function getSoroArticles(): Promise<SoroArticle[]> {
  if (SORO_TOKEN === "off") return [];
  try {
    const out: SoroArticle[] = [];
    let totalPages = 1;
    for (let page = 1; page <= Math.min(totalPages, MAX_PAGES); page++) {
      const data = await getJson(`${SORO_EMBED_URL}/articles?page=${page}`);
      if (!isObj(data) || !Array.isArray(data.articles)) throw new Error("Unexpected Soro list");
      totalPages = Number(data.totalPages) || 0;
      for (const raw of data.articles) {
        const a = parseArticle(raw);
        if (a) out.push(a);
      }
    }
    const seen = new Set<string>();
    return out
      .filter((a) => (seen.has(a.slug) ? false : (seen.add(a.slug), true)))
      .sort((a, b) => b.date.getTime() - a.date.getTime());
  } catch (err) {
    if (!building) throw err;
    console.warn(`[soro] feed unavailable at build, continuing without it: ${String(err)}`);
    return [];
  }
}

export async function getSoroArticle(slug: string): Promise<SoroArticle | undefined> {
  return (await getSoroArticles()).find((a) => a.slug === slug);
}

/** Sanitised article body. `knownSlugs` are the blog posts that exist, for internal links. */
export async function getSoroBody(id: string, knownSlugs: ReadonlySet<string>): Promise<string> {
  const data = await getJson(`${SORO_EMBED_URL}/article/${id}`);
  if (!isObj(data) || typeof data.content !== "string") throw new Error("Unexpected Soro article");
  return sanitiseHtml(data.content, knownSlugs);
}

/* ------------------------------------------------------------------ text and HTML */

const cleanText = (s: string) =>
  s
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const escapeText = (s: string) => s.replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s: string) =>
  s
    .replace(/&(?!#?\w+;)/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/** Tags kept from Soro's HTML. Everything else is dropped; its text stays. */
const ALLOWED = new Set([
  "p", "h2", "h3", "h4", "ul", "ol", "li", "strong", "em", "b", "i", "blockquote",
  "table", "thead", "tbody", "tr", "th", "td", "a", "br", "hr",
]); // prettier-ignore
const VOID = new Set(["br", "hr"]);
/** Elements removed together with everything inside them. */
const DROP_WITH_CONTENT =
  /<(script|style|iframe|noscript|svg|object|embed|form|template|figure|picture|video|audio)\b[\s\S]*?(?:<\/\1\s*>|$)/gi;

const OWN_HOSTS = /^(?:www\.)?omega-construction\.co\.nz$/i;
const SITE_ROOTS = new Set([
  "about", "areas", "blog", "contact", "health-safety", "products", "projects", "services",
]); // prettier-ignore

/**
 * Returns a safe href: links to this site become relative (blog posts at /blog/<slug>),
 * external links are kept, anything that isn't http(s) is dropped.
 */
function resolveHref(raw: string, knownSlugs: ReadonlySet<string>): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim(), "https://www.omega-construction.co.nz");
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!OWN_HOSTS.test(url.hostname)) return url.href;
  const segments = url.pathname.split("/").filter(Boolean);
  if (!segments.length) return "/";
  const last = segments[segments.length - 1];
  const post = url.searchParams.get("post");
  if (post && knownSlugs.has(post)) return `/blog/${post}`;
  if ((segments.length === 1 || segments[0] === "blog") && knownSlugs.has(last)) {
    return `/blog/${last}`;
  }
  if (SITE_ROOTS.has(segments[0])) return `/${segments.join("/")}`;
  return "/blog";
}

/** Rebuilds HTML from the allow-list. Output only ever contains tags written here. */
export function sanitiseHtml(html: string, knownSlugs: ReadonlySet<string>): string {
  const src = html.replace(/<!--[\s\S]*?-->/g, "").replace(DROP_WITH_CONTENT, "");
  const open: string[] = [];
  let out = "";
  let last = 0;
  const tag = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  for (let m = tag.exec(src); m; m = tag.exec(src)) {
    out += escapeText(src.slice(last, m.index));
    last = tag.lastIndex;
    const name = m[1].toLowerCase();
    if (!ALLOWED.has(name)) continue;
    if (m[0][1] === "/") {
      const at = open.lastIndexOf(name);
      if (at === -1) continue;
      while (open.length > at) out += `</${open.pop()}>`;
    } else if (VOID.has(name)) {
      out += `<${name}>`;
    } else if (name === "a") {
      const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(m[2]);
      const to = href ? resolveHref(href[1] ?? href[2] ?? href[3] ?? "", knownSlugs) : null;
      if (!to) continue;
      // A link can't sit inside another link.
      const at = open.lastIndexOf("a");
      if (at !== -1) while (open.length > at) out += `</${open.pop()}>`;
      out += to.startsWith("/")
        ? `<a href="${escapeAttr(to)}">`
        : `<a href="${escapeAttr(to)}" rel="noopener noreferrer" target="_blank">`;
      open.push("a");
    } else {
      out += `<${name}>`;
      open.push(name);
    }
  }
  out += escapeText(src.slice(last));
  while (open.length) out += `</${open.pop()}>`;
  return out.replace(/<p>\s*<\/p>/g, "").trim();
}

export const readingMinutes = (html: string) =>
  Math.max(1, Math.round(html.replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).length / 220));

/* ------------------------------------------------------------------ hero photo */

export interface Hero {
  src: string;
  alt: string;
}

const projectHero = (slug: string): Hero[] =>
  projects
    .filter((p) => p.slug === slug)
    .map((p) => ({ src: p.hero, alt: `${p.title}, ${p.location}, built by Omega Construction` }));

const commercialPool: Hero[] = [
  ...projects
    .filter((p) => p.category === "Commercial")
    .map((p) => ({ src: p.hero, alt: `${p.title}, ${p.location}, built by Omega Construction` })),
  serviceImages["interior-fit-outs-refurbishment"],
  serviceImages["hospitality-fit-outs"],
].filter(Boolean);

const residentialPool: Hero[] = [
  ...projects
    .filter((p) => p.category === "Residential")
    .map((p) => ({ src: p.hero, alt: `${p.title}, ${p.location}, built by Omega Construction` })),
  serviceImages["residential-building-renovations"],
  serviceImages["alterations-structural-work"],
].filter(Boolean);

// First match wins, so the specific topics come first.
const TOPICS: { test: RegExp; pool: Hero[] }[] = [
  {
    test: /seismic|earthquake|strengthen|nbs/,
    pool: [serviceImages["seismic-strengthening"], ...projectHero("andrew-baxter-drive")],
  },
  {
    test: /reclad|weathertight|leak|cladding/,
    pool: [serviceImages["recladding-weathertightness"], ...projectHero("urban-oasis-ponsonby")],
  },
  {
    test: /commercial|office|retail|fit-?out|hospitality|cafe|restaurant|bar|school|education|health|clinic|warehouse|industrial|tenant/,
    pool: commercialPool,
  },
  {
    test: /home|house|resident|renovat|extension|alteration|kitchen|bathroom|villa|bungalow|deck/,
    pool: residentialPool,
  },
];
const FALLBACK = [...commercialPool, ...residentialPool];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * A real Omega project photo for each article, keyed by slug. Articles choose oldest first, so
 * a new article never changes the photo on an older one, and photos already taken are avoided
 * while the topic still has unused ones.
 */
export function pickHeroes(articles: SoroArticle[]): Map<string, Hero> {
  const used = new Set<string>();
  const picks = new Map<string, Hero>();
  for (const a of [...articles].sort((x, y) => x.date.getTime() - y.date.getTime())) {
    const topic = TOPICS.find((t) => t.test.test(a.slug))?.pool.filter(Boolean) ?? [];
    const list = topic.length ? topic : FALLBACK;
    const start = hash(a.slug) % list.length;
    const rotated = [...list.slice(start), ...list.slice(0, start)];
    const pick =
      rotated.find((h) => !used.has(h.src)) ??
      FALLBACK.find((h) => !used.has(h.src)) ??
      rotated[0];
    used.add(pick.src);
    picks.set(a.slug, pick);
  }
  return picks;
}

import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import { JsonLd, ORG_ID, absoluteUrl } from "@/lib/seo";
import { getSoroArticles, getSoroBody, pickHeroes, readingMinutes } from "@/lib/soro";
import { site } from "@/lib/site";

/** Articles published in Soro after a deploy are rendered on first visit, then cached. */
export const revalidate = 3600;
export const dynamicParams = true;

type Params = { slug: string };

export async function generateStaticParams(): Promise<Params[]> {
  return (await getSoroArticles()).map((a) => ({ slug: a.slug }));
}

const fmt = new Intl.DateTimeFormat("en-NZ", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Pacific/Auckland",
});

async function load(slug: string) {
  const articles = await getSoroArticles();
  const article = articles.find((a) => a.slug === slug);
  if (!article) return null;
  return { article, articles, hero: pickHeroes(articles).get(slug)! };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) return {};
  const { article, hero } = data;
  return {
    title: article.title,
    description: article.excerpt || undefined,
    alternates: { canonical: `/blog/${article.slug}` },
    openGraph: {
      type: "article",
      title: article.title,
      description: article.excerpt || undefined,
      publishedTime: article.date.toISOString(),
      images: [{ url: hero.src, alt: hero.alt }],
    },
  };
}

export default async function BlogPost({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) notFound();
  const { article, articles, hero } = data;

  const body = await getSoroBody(article.id, new Set(articles.map((a) => a.slug)));
  const heroes = pickHeroes(articles);
  const more = articles.filter((a) => a.slug !== article.slug).slice(0, 3);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: article.title,
          description: article.excerpt || undefined,
          datePublished: article.date.toISOString(),
          image: absoluteUrl(hero.src),
          url: absoluteUrl(`/blog/${article.slug}`),
          mainEntityOfPage: absoluteUrl(`/blog/${article.slug}`),
          author: { "@id": ORG_ID },
          publisher: { "@id": ORG_ID },
          inLanguage: "en-NZ",
        }}
      />
      <PageHeader
        crumbs={[
          { label: "Home", href: "/" },
          { label: "Blog", href: "/blog" },
          { label: article.title },
        ]}
        title={article.title}
      >
        <div className="mt-5 flex flex-wrap items-center gap-3 text-sm text-white/70">
          <time dateTime={article.date.toISOString()}>{fmt.format(article.date)}</time>
          <span className="text-white/30">·</span>
          <span>{readingMinutes(body)} min read</span>
        </div>
      </PageHeader>

      <div className="mx-auto max-w-7xl px-6">
        <div className="relative -mt-8 aspect-[21/9] overflow-hidden rounded-2xl border border-line bg-ink-2 shadow-lg">
          <Image
            src={hero.src}
            alt={hero.alt}
            fill
            priority
            sizes="(max-width: 1280px) 100vw, 1280px"
            className="object-cover"
          />
        </div>
      </div>

      <section className="mx-auto max-w-7xl px-6 py-16 md:py-20">
        <div className="grid gap-12 md:grid-cols-12">
          <article
            className="soro-prose md:col-span-8"
            dangerouslySetInnerHTML={{ __html: body }}
          />
          <aside className="md:col-span-4">
            <div className="sticky top-28 rounded-xl border border-line-2 bg-sand p-7">
              <h2 className="font-display text-xl font-bold text-ink">Planning a project?</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate">
                Talk to Dave directly about commercial builds, fit-outs, renovations and
                structural work across Auckland.
              </p>
              <Link
                href="/contact"
                className="mt-6 block rounded bg-accent px-5 py-3 text-center font-semibold text-white transition-colors hover:bg-accent-strong"
              >
                Request a quote
              </Link>
              <a
                href={site.phoneHref}
                className="mt-3 block text-center text-sm font-semibold text-accent hover:text-accent-strong"
              >
                Call {site.phone}
              </a>
            </div>
          </aside>
        </div>
      </section>

      {more.length > 0 && (
        <section className="border-t border-line bg-sand">
          <div className="mx-auto max-w-7xl px-6 py-16 md:py-20">
            <div className="flex items-end justify-between">
              <h2 className="font-display text-2xl font-bold text-ink md:text-3xl">
                More articles
              </h2>
              <Link href="/blog" className="font-semibold text-accent hover:text-accent-strong">
                View all →
              </Link>
            </div>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {more.map((a) => {
                const h = heroes.get(a.slug);
                return (
                  <Link
                    key={a.slug}
                    href={`/blog/${a.slug}`}
                    className="group overflow-hidden rounded-lg border border-line bg-surface"
                  >
                    <div className="relative aspect-[16/9] overflow-hidden bg-ink-2">
                      {h && (
                        <Image
                          src={h.src}
                          alt={h.alt}
                          fill
                          sizes="(max-width: 640px) 100vw, 33vw"
                          className="object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      )}
                    </div>
                    <div className="p-5">
                      <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                        {fmt.format(a.date)}
                      </span>
                      <h3 className="mt-1 font-display text-lg font-bold leading-snug text-ink group-hover:text-accent">
                        {a.title}
                      </h3>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </>
  );
}

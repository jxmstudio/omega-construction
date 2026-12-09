import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import PageHeader from "@/components/PageHeader";
import { getSoroArticles, pickHeroes } from "@/lib/soro";

/** New Soro articles appear within the hour (matches SORO_REVALIDATE). */
export const revalidate = 3600;

const title = "Building Advice & Insights Auckland";
const description =
  "Practical advice on commercial construction, fit-outs, renovations, seismic strengthening and building in Auckland from the team at Omega Construction.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/blog" },
  openGraph: { title, description },
};

const fmt = new Intl.DateTimeFormat("en-NZ", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Pacific/Auckland",
});

export default async function BlogIndex() {
  const articles = await getSoroArticles();
  const heroes = pickHeroes(articles);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", href: "/" }, { label: "Blog" }]}
        title="Building advice & insights"
        intro="Straight-talking guidance on commercial builds, fit-outs, renovations and structural work in Auckland, from a Registered Master Builder with over 30 years on the tools."
      />

      <section className="mx-auto max-w-7xl px-6 py-16 md:py-20">
        {articles.length === 0 ? (
          <div className="rounded-xl border border-line-2 bg-sand p-10 text-center">
            <h2 className="font-display text-2xl font-bold text-ink">Articles coming soon</h2>
            <p className="mt-3 text-slate">
              In the meantime, have a look at{" "}
              <Link href="/projects" className="font-semibold text-accent hover:text-accent-strong">
                our recent projects
              </Link>
              .
            </p>
          </div>
        ) : (
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((a, i) => {
              const hero = heroes.get(a.slug);
              return (
                <Link
                  key={a.slug}
                  href={`/blog/${a.slug}`}
                  className="group flex flex-col overflow-hidden rounded-lg border border-line bg-surface transition-shadow hover:shadow-lg"
                >
                  <div className="relative aspect-[16/10] overflow-hidden bg-ink-2">
                    {hero && (
                      <Image
                        src={hero.src}
                        alt={hero.alt}
                        fill
                        priority={i < 3}
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <time
                      dateTime={a.date.toISOString()}
                      className="text-xs font-semibold uppercase tracking-wider text-accent"
                    >
                      {fmt.format(a.date)}
                    </time>
                    <h2 className="mt-2 font-display text-xl font-bold leading-snug text-ink group-hover:text-accent">
                      {a.title}
                    </h2>
                    {a.excerpt && (
                      <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-slate">
                        {a.excerpt}
                      </p>
                    )}
                    <span className="mt-auto pt-5 text-sm font-semibold text-accent">
                      Read article →
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

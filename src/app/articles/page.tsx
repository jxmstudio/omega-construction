import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/components/PageHeader";
import { SORO_EMBED_URL, SORO_TOKEN } from "@/lib/soro";

/**
 * Connection page for Soro (trysoro.com), the tool Dave writes blog articles in.
 *
 * Soro only treats a site as connected once its "Blog Widget" snippet is on a page, and it
 * links to articles as <this page>?post=<slug> (redirected to /blog/<slug> in next.config.ts).
 * The articles themselves are published as normal pages under /blog (src/lib/soro.ts), so the
 * widget stays hidden here: it shows AI-generated images, which the site doesn't use.
 * Not linked from anywhere, not indexed, not in the sitemap.
 */
export const metadata: Metadata = {
  title: "Articles",
  robots: { index: false, follow: true },
  alternates: { canonical: "/blog" },
};

export default function ArticlesPage() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", href: "/" }, { label: "Articles" }]}
        title="Our articles live on the blog"
      >
        <p className="mt-6">
          <Link
            href="/blog"
            className="inline-block rounded bg-accent px-5 py-3 font-semibold text-white hover:bg-accent-strong"
          >
            Go to the blog
          </Link>
        </p>
      </PageHeader>
      {SORO_TOKEN !== "off" && (
        <div hidden aria-hidden="true">
          <div id="soro-blog" />
          <script src={SORO_EMBED_URL} defer />
        </div>
      )}
    </>
  );
}

import assert from "node:assert/strict";
import LocalizedLayout, {
  generateStaticParams as locales,
} from "@/app/[locale]/layout";
import * as home from "@/app/[locale]/page";
import * as guide from "@/app/[locale]/guide/page";
import * as articles from "@/app/[locale]/articles/page";
import * as detail from "@/app/[locale]/articles/[slug]/page";
import * as japaneseDetail from "@/app/(ja)/articles/[slug]/page";
import { articleSlugs } from "@/features/graph-editor/samples/article-examples";
import { getAppLocaleFromParam } from "@/lib/site-paths";

assert.deepEqual(locales(), [{ locale: "en" }, { locale: "zh-hans" }]);
assert.deepEqual(
  detail.generateStaticParams(),
  articleSlugs.map((slug) => ({ slug })),
);
assert.equal(getAppLocaleFromParam("en"), "en");
assert.equal(getAppLocaleFromParam("zh-hans"), "zh-Hans");

// Japanese uses unprefixed routes. Invalid prefixes must never select a page.
await Promise.all(
  ["", "ja", "fr", "zh-Hans", "constructor", "__proto__"].map(
    async (locale) => {
      assert.equal(getAppLocaleFromParam(locale), undefined);
      const props = { params: Promise.resolve({ locale, slug: "edge-list" }) };
      await assert.rejects(
        LocalizedLayout({ ...props, children: null }),
        /404/,
      );
      await Promise.all(
        [home, guide, articles, detail].map(async (route) => {
          assert.deepEqual(await route.generateMetadata(props), {});
          await assert.rejects(route.default(props), /404/);
        }),
      );
    },
  ),
);

await Promise.all(
  [
    { route: japaneseDetail, params: { slug: "missing" } },
    ...locales().map(({ locale }) => ({
      route: detail,
      params: { locale, slug: "missing" },
    })),
  ].map(async ({ route, params }) => {
    const props = { params: Promise.resolve(params) };
    assert.deepEqual(await route.generateMetadata(props), {});
    await assert.rejects(route.default(props), /404/);
  }),
);

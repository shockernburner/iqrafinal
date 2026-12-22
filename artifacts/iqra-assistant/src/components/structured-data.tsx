// Schema.org JSON-LD structured data for the public, prerendered marketing
// pages. These components render a <script type="application/ld+json"> node
// directly in the page markup so the schema is present in the very first HTML
// response (the "/" route is prerendered at build time via
// scripts/prerender.mjs), letting search engines and AI crawlers understand the
// brand, mission, and page role without executing JavaScript.

const SITE_ORIGIN = "https://iqra.live";

const ORG_ID = `${SITE_ORIGIN}/#organization`;
const WEBSITE_ID = `${SITE_ORIGIN}/#website`;
const APP_ID = `${SITE_ORIGIN}/#app`;

export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=live.iqra.app";

const ORG_DESCRIPTION =
  "IQRA is an Islamic ethics and leadership chat assistant that provides guidance rooted in traditional texts. It is not a general-purpose chatbot and does not issue religious rulings (fatawa).";

const organizationNode = {
  "@type": "Organization",
  "@id": ORG_ID,
  name: "IQRA",
  url: `${SITE_ORIGIN}/`,
  logo: `${SITE_ORIGIN}/apple-touch-icon.png`,
  image: `${SITE_ORIGIN}/opengraph.jpg`,
  description: ORG_DESCRIPTION,
  email: "contact@iqra.live",
  sameAs: [PLAY_STORE_URL],
};

const websiteNode = {
  "@type": "WebSite",
  "@id": WEBSITE_ID,
  url: `${SITE_ORIGIN}/`,
  name: "IQRA",
  description:
    "Classical wisdom for principled decisions — an Islamic ethics and leadership companion for reflection, grounded in classical texts.",
  publisher: { "@id": ORG_ID },
  inLanguage: "en",
};

// The assistant itself, on the web and as the Android app.
const appNode = {
  "@type": "SoftwareApplication",
  "@id": APP_ID,
  name: "IQRA",
  url: `${SITE_ORIGIN}/`,
  description:
    "An AI assistant for Islamic questions on ethics, leadership, halal finance and zakat, with answers grounded in traditional Islamic texts.",
  applicationCategory: "EducationalApplication",
  operatingSystem: "Web, Android",
  installUrl: PLAY_STORE_URL,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  publisher: { "@id": ORG_ID },
};

function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}

/** Site-level Organization + WebSite schema for the home/landing page. */
export function HomeStructuredData() {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@graph": [organizationNode, websiteNode, appNode],
      }}
    />
  );
}

/** FAQPage schema for questions that are also shown on the page. */
export function FaqStructuredData({ faqs }: { faqs: { q: string; a: string }[] }) {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqs.map(({ q, a }) => ({
          "@type": "Question",
          name: q,
          acceptedAnswer: { "@type": "Answer", text: a },
        })),
      }}
    />
  );
}

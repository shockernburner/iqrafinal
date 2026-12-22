# SEO Strategy

## In scope
- Indexable public anonymous routes: `/`, `/donors`, `/corporate-sponsors`, `/terms`, `/privacy`
- Shared frontend HTML shell and static assets (`index.html`, `public/robots.txt`, `public/sitemap.xml`, favicon/PWA assets)
- Technical governance for public utility routes: `/login`, `/register`, `/forgot-password`, `/reset-password`
- Any future public-facing marketing or landing pages added to the frontend shell

## Out of scope
- Authenticated chat experience at `/`
- Authenticated donation flow at `/donate` and `/donate/thank-you`
- Admin pages at `/admin`
- API routes under `/api/**`

## Target audience
- People seeking Islamic ethics and leadership guidance rooted in traditional texts.
- Potential donors, partners, and institutions evaluating the mission via public pages such as `/our-vision`.

## Primary keywords
- Brand: "IQRA", "IQRA app", "IQRA AI".
- Topic: "Islamic AI assistant", "ask Islamic questions", "Islamic Q&A", "halal finance questions", "is a Shariah credit card halal", "Islamic home financing (murabaha, ijara, diminishing musharakah)", "zakat on gold and shares", "is working at a bank halal", "Islamic ethics guidance".
- The home page title, description and FAQ (`components/landing-faq.tsx`) target these.

## AI search (answer engines)
- `public/llms.txt` summarises IQRA for AI systems and repeats the landing FAQ; keep the two in step.
- `public/robots.txt` names the AI search and answer crawlers (OpenAI, Anthropic, Perplexity, Google-Extended, Applebot-Extended, Bing) as allowed.
- JSON-LD (`components/structured-data.tsx`): Organization (with the Play Store listing in `sameAs`), WebSite, SoftwareApplication, and FAQPage. Google stopped showing FAQ rich results in May 2026; the FAQ is there for readers and answer engines, which read the prerendered HTML.
- Shared answers (`/share/...`) stay `noindex`: they are personal.

## Dismissed categories
- None yet.

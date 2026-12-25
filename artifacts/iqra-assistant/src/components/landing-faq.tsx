import { FaqStructuredData } from "@/components/structured-data";
import { SHOW_DONATIONS } from "@/lib/donations-visibility";
import { isStoreApp } from "@/lib/in-app";

const APP_QUESTION = "Is there an IQRA app?";

// Plain questions and answers about IQRA itself, shown on the landing page.
// They are in the prerendered HTML, so search engines and AI answer engines
// that don't run JavaScript can read and quote them. Keep the copy factual:
// llms.txt repeats it.
export const FAQS: { q: string; a: string }[] = [
  {
    q: "What is IQRA?",
    a: "IQRA.LIVE is a source-grounded Islamic Q&A platform built to serve one Muslim Ummah first. It helps everyday seekers navigate faith, family, ethics, halal wealth, and daily decisions using verified classical texts instead of generic AI guesswork.",
  },
  {
    q: "Where do IQRA's answers come from?",
    a: "Every answer is grounded in our indexed library of 8,000+ classical Islamic texts and 1,500,000+ indexed pages—anchored by Al-Maktaba al-Shamela, authenticated Hadith collections, and classical Fiqh works. We are continuously expanding this library, inshallah.",
  },
  {
    q: "Does IQRA give fatwas?",
    a: "No. IQRA follows a 'Guide, Don't Dictate' philosophy. We never issue formal legal rulings (fatwas); instead, we present foundational Islamic principles, scholarly perspectives, and source references so you can make informed decisions or consult a qualified local scholar.",
  },
  {
    q: "Can IQRA help me decide whether a bank account, credit card or mortgage is halal?",
    a: "Yes. IQRA breaks down the underlying contract structure—such as fixed fees versus compounding charges, late-payment clauses, and Shariah board oversight—against classical Islamic finance principles so you know what to verify before signing.",
  },
  {
    q: "Can IQRA help me work out my zakat?",
    a: "Yes. IQRA guides you through nisab thresholds, zakatable assets, deductions, and scholarly nuances across cash, gold, investments, and business inventory using sourced Fiqh references.",
  },
  {
    q: "Which languages does IQRA answer in?",
    a: "IQRA answers in all languages—ask in the language you are most comfortable with, and receive source-grounded guidance drawn from our 8,000+ classical Islamic texts and 1,500,000+ indexed pages.",
  },
  {
    q: "Is IQRA free?",
    a: SHOW_DONATIONS
      ? "Yes. Guests and registered members receive free questions powered by the Sadaqah Jariyah of our donors and corporate sponsors, as we work toward making source-grounded guidance free for every seeker worldwide."
      : "Yes. Guests and registered members receive free questions, as we work toward making source-grounded guidance free for every seeker worldwide.",
  },
  {
    q: APP_QUESTION,
    a: "Yes. You can access IQRA anytime on the web at iqra.live or download the Android app on the Google Play Store.",
  },
];

export function LandingFaq() {
  // Inside the Android or iOS app the person already has the app, and the iOS app may not point to Google Play.
  const faqs = isStoreApp() ? FAQS.filter(({ q }) => q !== APP_QUESTION) : FAQS;
  return (
    <section className="max-w-3xl mx-auto px-6 pb-20" aria-labelledby="faq-heading" data-testid="section-faq">
      <FaqStructuredData faqs={faqs} />
      <h2 id="faq-heading" className="mb-8 text-center font-serif text-3xl sm:text-4xl font-normal text-foreground">
        Questions about IQRA
      </h2>
      <div className="divide-y divide-border/60 rounded-3xl bg-card px-6 sm:px-8 shadow-sm">
        {faqs.map(({ q, a }) => (
          <details key={q} className="group py-5">
            <summary className="cursor-pointer list-none font-serif text-lg text-foreground marker:hidden">
              {q}
            </summary>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

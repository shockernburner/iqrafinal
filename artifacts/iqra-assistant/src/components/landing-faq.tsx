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
    a: "IQRA is an AI assistant for Islamic questions. It answers questions on ethics, character, leadership and everyday decisions, such as halal finance, zakat and work, with guidance grounded in traditional Islamic texts rather than generic chatbot advice.",
  },
  {
    q: "Where do IQRA's answers come from?",
    a: "Each answer is drawn from IQRA's own library of classical and contemporary Islamic books. IQRA searches that library for the passages that bear on your question and builds its answer from them, citing the sources it used, and it shows how confident it is in each answer.",
  },
  {
    q: "Does IQRA give fatwas?",
    a: "No. IQRA explains what the traditional texts say and the questions worth asking, but it does not issue religious rulings. For a ruling on your specific situation, consult a qualified scholar.",
  },
  {
    q: "Can IQRA help me decide whether a bank account, credit card or mortgage is halal?",
    a: "Yes. Islamic finance is one of the most common things people ask about: savings accounts, Shariah credit cards, home financing such as murabaha, ijara and diminishing musharakah, investing, and whether a job at a conventional bank is permissible. IQRA explains the principles involved and the questions to ask the provider before you sign.",
  },
  {
    q: "Can IQRA help me work out my zakat?",
    a: "Yes. IQRA can explain the nisab, the lunar year, which assets count (cash, gold, silver, shares, business stock), and how debts affect what is due, so you can work out your zakat with confidence.",
  },
  {
    q: "Which languages does IQRA answer in?",
    a: "IQRA replies in whatever language you write in, such as English, Arabic or Bengali.",
  },
  {
    q: "Is IQRA free?",
    a: SHOW_DONATIONS
      ? "You can ask IQRA questions free, without creating an account. Donors and sponsors pay for the free questions, and question packs are available if you need more."
      : "You can ask IQRA questions free, without creating an account. Question packs are available if you need more.",
  },
  {
    q: APP_QUESTION,
    a: "Yes. IQRA is on Google Play for Android, and the website at iqra.live works on any phone or computer. An iPhone app is coming.",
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

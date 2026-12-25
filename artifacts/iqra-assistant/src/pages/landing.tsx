import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Eye, Users, Heart, Building2, Mail } from "lucide-react";
import { useSeo } from "@/hooks/use-seo";
import { HomeStructuredData } from "@/components/structured-data";
import { LandingFaq } from "@/components/landing-faq";
import { usePitchVideo, useSiteContent } from "@/lib/site-content";
import { PitchVideoPlayer, safeVideoSrc } from "@/components/pitch-video";
import {
  useGetSiteStats,
  useGetDonors,
  recordVisit,
  getGetSiteStatsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { DonorList } from "@/components/donor-list";
import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";
import { GuestAsk } from "@/components/guest-ask";
import logoPng from "@/assets/logo.png";
import { QUESTION_PACKS } from "@/components/plan-options";
import { isAndroidApp } from "@/lib/android-app";
import { SHOW_DONATIONS } from "@/lib/donations-visibility";
import {
  CORPORATE_SPONSORSHIP_MAILTO,
  CorporateSponsorsEmpty,
  CorporateSponsorsMarquee,
  useCorporateSponsors,
} from "@/components/corporate-sponsors";

const VISIT_KEY = "iqra-visit-counted";

function StatsBar() {
  const queryClient = useQueryClient();
  const { data } = useGetSiteStats({
    // @ts-ignore - generated hook option typing requires queryKey but it is supplied internally
    query: { retry: false },
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem(VISIT_KEY) === "1") return;
    sessionStorage.setItem(VISIT_KEY, "1");
    recordVisit()
      .then(() => queryClient.invalidateQueries({ queryKey: getGetSiteStatsQueryKey() }))
      .catch(() => {});
  }, [queryClient]);

  const visits = data?.pageVisits ?? 0;
  const members = data?.registeredUsers ?? 0;

  return (
    <div className="mt-10 flex flex-wrap items-center gap-3">
      <div
        className="inline-flex items-center gap-3 rounded-full border border-border/60 bg-card px-5 py-2.5 shadow-sm"
        data-testid="stat-page-visits"
      >
        <Eye className="w-4 h-4 text-primary" />
        <span className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums">
            {visits.toLocaleString()}
          </span>{" "}
          total visits
        </span>
      </div>
      <div
        className="inline-flex items-center gap-3 rounded-full border border-border/60 bg-card px-5 py-2.5 shadow-sm"
        data-testid="stat-registered-users"
      >
        <Users className="w-4 h-4 text-primary" />
        <span className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums">
            {members.toLocaleString()}
          </span>{" "}
          registered {members === 1 ? "member" : "members"}
        </span>
      </div>
    </div>
  );
}

const DONOR_PREVIEW_COUNT = 10;

// Shown only once an admin has published a verified video link.
function FounderPitchSection() {
  const video = usePitchVideo();
  if (!video || !safeVideoSrc(video)) return null;

  return (
    <section className="max-w-4xl mx-auto px-6 pb-20" aria-labelledby="founder-pitch-heading" data-testid="section-founder-pitch">
      <div className="text-center mb-6">
        <p className="text-sm font-medium uppercase tracking-wider text-primary">A message from our founder</p>
        <h2 id="founder-pitch-heading" className="mt-2 font-serif text-2xl sm:text-3xl font-bold text-foreground">
          Why we are building IQRA
        </h2>
      </div>
      <PitchVideoPlayer video={video} />
    </section>
  );
}

function CorporateSponsorsSection() {
  const { sponsors, isLoading } = useCorporateSponsors();
  if (isLoading) return null;

  return (
    <section className="max-w-5xl mx-auto px-6 pb-20" aria-labelledby="corporate-sponsors-heading">
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center p-3 bg-primary/10 text-primary rounded-full mb-4">
          <Building2 className="w-6 h-6" />
        </div>
        <h2 id="corporate-sponsors-heading" className="font-serif text-3xl font-bold text-foreground">
          Our Corporate Sponsors
        </h2>
        <p className="mt-3 text-muted-foreground max-w-xl mx-auto">
          Organisations funding free questions as we work toward free, source-grounded guidance for the entire Ummah.{" "}
          <strong className="font-semibold text-foreground">A sponsor never influences an answer.</strong>
        </p>
      </div>
      {sponsors.length > 0 ? <CorporateSponsorsMarquee sponsors={sponsors} /> : <CorporateSponsorsEmpty />}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
        {sponsors.length > 0 && (
          <Link href="/corporate-sponsors">
            <Button variant="outline" data-testid="link-view-all-corporate-sponsors">View all sponsors</Button>
          </Link>
        )}
        <a href={CORPORATE_SPONSORSHIP_MAILTO}>
          <Button variant={sponsors.length > 0 ? "ghost" : "default"} data-testid="link-corporate-contact">
            <Mail className="w-4 h-4 mr-2" /> Contact for corporate sponsorship
          </Button>
        </a>
      </div>
    </section>
  );
}

function DonorsPreview() {
  const { data } = useGetDonors({
    // @ts-ignore - generated hook option typing requires queryKey but it is supplied internally
    query: { retry: false },
  });
  const donors = data?.donors ?? [];

  if (donors.length === 0) return null;

  return (
    <section className="max-w-4xl mx-auto px-6 pb-24" aria-labelledby="donors-heading">
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center p-3 bg-primary/10 text-primary rounded-full mb-4">
          <Heart className="w-6 h-6 fill-primary" />
        </div>
        <h2 id="donors-heading" className="font-serif text-3xl font-bold text-foreground">Our Donors</h2>
        <p className="mt-3 text-muted-foreground max-w-xl mx-auto">
          Generous supporters whose <em>Sadaqah Jariyah</em> pays for free questions, helping us keep authentic Islamic guidance open to every seeker worldwide.
        </p>
      </div>
      <DonorList donors={donors.slice(0, DONOR_PREVIEW_COUNT)} testId="list-donors-preview" />
      <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
        <Link href="/donors">
          <Button variant="outline" data-testid="link-view-all-donors">
            {donors.length > DONOR_PREVIEW_COUNT ? `View all ${donors.length} donors` : "View all donors"}
          </Button>
        </Link>
        {!isAndroidApp() && (
          <Link href="/donate">
            <Button data-testid="link-donors-donate">
              <Heart className="w-4 h-4 mr-2" /> Become a donor
            </Button>
          </Link>
        )}
      </div>
    </section>
  );
}

// Topics people most often bring. Tapping one puts a starter question in the
// box, which they can edit before asking.
const TOPICS = [
  { id: "wealth", label: "Halal wealth & zakat", question: "How do I keep my wealth halal and work out the zakat I owe?" },
  { id: "family", label: "Marriage & family", question: "How can I build a marriage and family life rooted in Islamic values?" },
  { id: "forgiving", label: "Forgiving & mending ties", question: "How do I forgive someone and mend a broken family tie?" },
  { id: "honesty", label: "Honesty at work", question: "How do I stay honest at work when others around me cut corners?" },
  { id: "ummah", label: "Serving the Ummah", question: "How can I serve the Ummah in my everyday life?" },
  { id: "children", label: "Raising my children", question: "How do I raise my children with strong faith and good character?" },
];

function TopicPicker() {
  const [input, setInput] = useState("");

  return (
    <div className="rounded-3xl bg-card p-6 sm:p-7 shadow-xl shadow-foreground/5" data-testid="decision-picker">
      <h2 id="decision-heading" className="font-serif text-xl sm:text-2xl text-foreground">What's on your heart today?</h2>
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5" role="group" aria-labelledby="decision-heading">
        {TOPICS.map((t) => {
          const on = input === t.question;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={on}
              onClick={() => setInput(t.question)}
              className={`min-h-16 rounded-2xl border-[1.5px] px-3.5 py-3 text-left text-sm font-semibold transition-colors ${
                on
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background/40 text-foreground hover:border-primary"
              }`}
              data-testid={`decision-${t.id}`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <GuestAsk
        placeholder="Ask anything on your heart—faith, family, work, halal wealth, or serving the Ummah..."
        input={input}
        onInputChange={setInput}
      />
      <QuestionPacks />
    </div>
  );
}

// The question packs, shown under the question box. Inside the Android app
// Google Play sets the price in the buyer's currency, so prices are left out.
function QuestionPacks() {
  const inApp = isAndroidApp();
  return (
    <div className="mt-5 rounded-2xl border border-border/60 bg-background/40 p-4" data-testid="landing-packs">
      <p className="text-sm font-semibold text-foreground">Question packs</p>
      <p className="mt-1 text-xs text-muted-foreground">Paid once, never expire. Create an account to buy one.</p>
      <ul className="mt-3 grid grid-cols-2 gap-2">
        {QUESTION_PACKS.map((pack) => (
          <li key={pack.product} className="rounded-xl bg-card px-3 py-2 text-sm">
            <span className="font-semibold text-foreground">{pack.title}</span>
            {!inApp && <span className="block text-xs text-muted-foreground">{pack.price}</span>}
          </li>
        ))}
      </ul>
      <Link href="/register">
        <Button size="sm" variant="outline" className="mt-3 w-full" data-testid="link-landing-packs">
          Create an account
        </Button>
      </Link>
    </div>
  );
}

export default function Landing() {
  const { hero, pillars } = useSiteContent();

  useSeo({
    title: "IQRA — Islamic Q&A on Halal Finance, Zakat & Ethics",
    description:
      "Ask Islamic questions on halal finance, zakat, work and ethics, and get answers grounded in traditional Islamic texts, in your own language. Try it free.",
    robots: "index, follow",
    canonicalPath: "/",
  });

  return (
    <div className="min-h-screen bg-background">
      <HomeStructuredData />
      <PublicHeader width="max-w-6xl">
        {SHOW_DONATIONS && (
          <Link href="/donors">
            <Button variant="ghost" data-testid="link-nav-donors">Our Donors</Button>
          </Link>
        )}
        <Link href="/login">
          <Button variant="ghost" data-testid="link-nav-login">Sign in</Button>
        </Link>
        <Link href="/register">
          <Button className="bg-foreground text-background hover:bg-foreground/90" data-testid="link-nav-register">Create account</Button>
        </Link>
      </PublicHeader>

      <main>
        <section className="max-w-6xl mx-auto px-6 pt-8 pb-20 grid gap-12 lg:grid-cols-2 lg:items-start">
          <div className="lg:pt-6">
            <img src={logoPng} alt="" width={80} height={80} className="h-20 w-20" />
            <h1 className="mt-5 font-serif text-4xl sm:text-5xl font-normal text-foreground leading-tight">
              {hero.title}
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-muted-foreground max-w-xl">
              {hero.subtitle}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link href="/register">
                <Button size="lg" className="font-semibold" data-testid="link-hero-register">
                  Start with free questions
                </Button>
              </Link>
              <Link href="/login">
                <Button size="lg" variant="outline" className="font-semibold" data-testid="link-hero-login">
                  Sign in
                </Button>
              </Link>
            </div>
            <StatsBar />
          </div>
          <TopicPicker />
        </section>

        <FounderPitchSection />

        <section className="max-w-6xl mx-auto px-6 pb-20" aria-labelledby="steps-heading">
          <h2 id="steps-heading" className="mb-8 text-center font-serif text-3xl sm:text-4xl font-normal text-foreground">
            How IQRA sits with you
          </h2>
          <div className="grid gap-6 sm:grid-cols-3">
            {pillars.map((pillar, index) => (
              <Card key={pillar.title} className="border-0 bg-card shadow-sm">
                <CardContent className="pt-7">
                  <span className="inline-flex w-10 h-10 items-center justify-center rounded-full bg-secondary text-secondary-foreground font-bold" aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3 className="mt-4 mb-2 font-serif text-xl font-semibold text-foreground">{pillar.title}</h3>
                  <p className="text-[15px] leading-relaxed text-muted-foreground">{pillar.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {SHOW_DONATIONS && <CorporateSponsorsSection />}
        {SHOW_DONATIONS && <DonorsPreview />}

        <LandingFaq />
      </main>

      <PublicFooter />
    </div>
  );
}

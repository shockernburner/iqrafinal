import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Eye, Users, Heart, Building2, Mail } from "lucide-react";
import { useSeo } from "@/hooks/use-seo";
import { HomeStructuredData, PLAY_STORE_URL } from "@/components/structured-data";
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
import { isAndroidApp } from "@/lib/android-app";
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
          Organisations paying for free questions, as we work towards free, source-grounded guidance for everyone. A sponsor never influences an answer.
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
          Generous supporters whose sadaqah jāriyah pays for free questions, as we work towards making IQRA free for every seeker.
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

// The decisions people most often bring, with the questions worth asking
// before signing anything. Fixed copy: the admin-editable hero and pillars
// stay in site content.
const DECISIONS = [
  {
    id: "bank",
    label: "Opening a bank account",
    example: "I want to open a savings account for my family. Which kind is halal?",
    questions: [
      "Is it a current account, or a savings account built on profit-sharing (mudarabah)?",
      "Does the bank have its own Shariah board, and are its rulings published?",
      "Will my deposit ever be lent out at interest?",
    ],
  },
  {
    id: "card",
    label: "A Shariah Visa card",
    example: "My bank offers a Shariah Visa card. Is it really different from a normal credit card?",
    questions: [
      "Is the fee fixed, or does it grow with how much I owe?",
      "If I pay late, where does the late charge go? Many Islamic cards give it to charity.",
      "Which Shariah board approved this card?",
    ],
  },
  {
    id: "home",
    label: "A home or a car",
    example: "I am about to buy my first home with Islamic financing. What should I check?",
    questions: [
      "Is it murabaha, ijara or diminishing musharakah, and who owns it until it is paid?",
      "Who pays insurance and repairs while the bank still owns part of it?",
      "What happens if I pay early, or miss a month?",
    ],
  },
  {
    id: "invest",
    label: "Investing savings",
    example: "I have savings sitting idle. How can I invest them in a halal way?",
    questions: [
      "What does the fund actually hold, and who screens it?",
      "How is any impure income cleaned out (purified)?",
      "Am I sharing profit and loss, or being promised a fixed return?",
    ],
  },
  {
    id: "job",
    label: "A job offer",
    example: "I have been offered a job at a conventional bank. Can I take it?",
    questions: [
      "Is the company\u2019s main business halal?",
      "Will my own role write, witness or manage interest contracts?",
      "Is there a halal path I can grow toward from here?",
    ],
  },
  {
    id: "zakat",
    label: "Zakat on what I own",
    example: "I have cash, some gold and shares. How much zakat do I owe?",
    questions: [
      "Has my wealth reached the nisab and been held a full lunar year?",
      "Which of my assets count: cash, gold, shares, business stock?",
      "Do debts I owe reduce what is due?",
    ],
  },
];

function DecisionPicker() {
  const [pickedId, setPickedId] = useState("card");
  const picked = DECISIONS.find((d) => d.id === pickedId) ?? DECISIONS[0];

  return (
    <div className="rounded-3xl bg-card p-6 sm:p-7 shadow-xl shadow-foreground/5" data-testid="decision-picker">
      <h2 id="decision-heading" className="font-serif text-xl sm:text-2xl text-foreground">What are you deciding?</h2>
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5" role="group" aria-labelledby="decision-heading">
        {DECISIONS.map((d) => {
          const on = d.id === picked.id;
          return (
            <button
              key={d.id}
              type="button"
              aria-pressed={on}
              onClick={() => setPickedId(d.id)}
              className={`min-h-16 rounded-2xl border-[1.5px] px-3.5 py-3 text-left text-sm font-semibold transition-colors ${
                on
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background/40 text-foreground hover:border-primary"
              }`}
              data-testid={`decision-${d.id}`}
            >
              {d.label}
            </button>
          );
        })}
      </div>
      <div key={picked.id} className="majlis-fade-in mt-5 rounded-2xl bg-muted p-5">
        <p className="text-xs font-bold uppercase tracking-wider text-primary">Questions worth asking first</p>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed text-foreground">
          {picked.questions.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ol>
      </div>
      <p className="mt-5 text-sm text-muted-foreground">
        You might ask IQRA: <span className="italic text-foreground">"{picked.example}"</span>
      </p>
      <GuestAsk placeholder={`Ask your own question, e.g. "${picked.example}"`} suggestion={picked.example} />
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
        <Link href="/donors">
          <Button variant="ghost" data-testid="link-nav-donors">Our Donors</Button>
        </Link>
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
            <svg
              className="majlis-lamp text-primary"
              aria-hidden="true"
              width="48"
              height="72"
              viewBox="0 0 56 84"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M28 0v14" />
              <path d="M18 22h20l-3-8H21z" />
              <path d="M16 22c0 18 4 34 12 40 8-6 12-22 12-40" />
              <path d="M28 62v6" />
              <circle cx="28" cy="40" r="5" fill="currentColor" fillOpacity="0.25" stroke="none" />
            </svg>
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
            {!isAndroidApp() && (
              <a
                href={PLAY_STORE_URL}
                className="mt-4 inline-block text-sm font-semibold text-primary hover:underline"
                data-testid="link-play-store"
              >
                Get the Android app on Google Play
              </a>
            )}
            <StatsBar />
          </div>
          <DecisionPicker />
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

        <section className="max-w-6xl mx-auto px-6 pb-20">
          <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-secondary px-8 py-10 sm:px-12 text-secondary-foreground">
            <p className="flex-[1_1_420px] font-serif text-2xl sm:text-3xl leading-snug">
              Made for the student with one account and for the family business with twenty. The same care, the same sources.
            </p>
            <a href="#ask">
              <Button size="lg" className="bg-background text-secondary hover:bg-background/90 font-semibold" data-testid="link-band-ask">
                Bring my question
              </Button>
            </a>
          </div>
        </section>

        <LandingFaq />

        <CorporateSponsorsSection />
        <DonorsPreview />
      </main>

      <PublicFooter />
    </div>
  );
}

import { Button } from "@/components/ui/button";
import { Building2, Loader2, Mail } from "lucide-react";
import { useSeo } from "@/hooks/use-seo";
import {
  CORPORATE_SPONSORSHIP_MAILTO,
  CorporateSponsorsEmpty,
  SponsorTile,
  useCorporateSponsors,
} from "@/components/corporate-sponsors";
import { PublicFooter } from "@/components/public-footer";
import { PublicPage } from "@/components/public-page";

export default function CorporateSponsors() {
  useSeo({
    title: "Our Corporate Sponsors — IQRA",
    description:
      "The organisations whose sponsorship helps keep IQRA free for every seeker of Islamic guidance.",
    robots: "index, follow",
    canonicalPath: "/corporate-sponsors",
  });

  const { sponsors, isLoading } = useCorporateSponsors();

  return (
    <PublicPage
      actions={
        <a href={CORPORATE_SPONSORSHIP_MAILTO}>
          <Button data-testid="link-nav-corporate-contact">
            <Mail className="w-4 h-4 mr-2" /> Become a sponsor
          </Button>
        </a>
      }
    >

      <main className="max-w-5xl mx-auto px-6 pt-8 pb-24">
        <section className="text-center mb-12">
          <div className="inline-flex items-center justify-center p-4 bg-primary/10 text-primary rounded-full mb-6">
            <Building2 className="w-8 h-8" />
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl font-bold text-foreground leading-tight">
            Our Corporate Sponsors
          </h1>
          <p className="mt-6 text-lg text-muted-foreground max-w-2xl mx-auto">
            Organisations that stand behind free, source-grounded Islamic guidance. Listed in the order
            they joined us — thank you for your trust and support.
          </p>
        </section>

        {isLoading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : sponsors.length === 0 ? (
          <CorporateSponsorsEmpty />
        ) : (
          <div className="flex flex-wrap justify-center gap-x-12 gap-y-10" data-testid="list-corporate-sponsors">
            {sponsors.map((sponsor) => (
              <SponsorTile key={sponsor.id} sponsor={sponsor} />
            ))}
          </div>
        )}

        <p className="mt-12 text-center text-sm text-muted-foreground">
          Interested in sponsoring IQRA?{" "}
          <a href={CORPORATE_SPONSORSHIP_MAILTO} className="text-primary hover:underline font-medium">
            Contact us at donation@iqra.live
          </a>
          .
        </p>
      </main>

      <PublicFooter />
    </PublicPage>
  );
}

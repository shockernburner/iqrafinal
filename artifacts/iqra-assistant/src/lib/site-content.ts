import type { SiteContent, SiteHero, SitePillar, DonationPopup, PitchVideo } from "@workspace/api-client-react";
import { useGetSiteContent } from "@workspace/api-client-react";

// Default copy mirrors the original hardcoded landing / vision text so the
// prerendered (SSR, no-fetch) HTML and any pre-load render show real content;
// admin edits saved to `site_content` are merged over these at runtime.
export const DEFAULT_HERO: SiteHero = {
  title: "Classical wisdom for principled decisions",
  subtitle:
    "Walk with clarity. IQRA is your source-grounded AI guide for living, leading, and building with timeless Islamic wisdom.",
};

export const DEFAULT_PILLARS: SitePillar[] = [
  {
    title: "Rooted in tradition",
    body: "Guidance anchored in Al-Maktaba al-Shamela alongside a total library of 8,000+ classical Islamic texts and 1,500,000+ indexed pages—not generic advice or guesswork.",
  },
  {
    title: "Practical direction",
    body: "Ask real questions about faith, family, halal wealth, and daily ethics—and receive thoughtful, source-backed direction.",
  },
  {
    title: "Careful and consistent",
    body: "Built to guide, not dictate. IQRA stays faithful to authenticated sources instead of improvising.",
  },
];

export const DEFAULT_VISION_HERO: SiteHero = {
  title: "Grounded Islamic guidance, accessible to every believer",
  subtitle:
    "IQRA exists to make trustworthy, source-grounded guidance on Islamic ethics and leadership available to anyone — from a first question to a lifetime of reflection. Below is where we are headed over the next three years, and how we plan to get there.",
};

export const DEFAULT_POPUP: DonationPopup = {
  title: "Help more people ask IQRA",
  body: "Everyone can ask IQRA some questions free. Each answer costs us money, so question packs cover the rest for now. Your donation helps pay for the free questions. With enough donors and sponsors, we hope to make IQRA free for everyone. Every small donation is sadaqah jāriyah that helps others learn.",
  supportLabel: "Support us",
  laterLabel: "OK, I'll do it later",
};

// Editable copy blocks. The pitch video is managed separately (see usePitchVideo)
// because it is only ever set through the verified /admin/pitch-video endpoint.
export type EditableSiteContent = Required<Omit<SiteContent, "pitchVideo">>;

export const DEFAULT_CONTENT: EditableSiteContent = {
  hero: DEFAULT_HERO,
  pillars: DEFAULT_PILLARS,
  visionHero: DEFAULT_VISION_HERO,
  popup: DEFAULT_POPUP,
};

export function mergeContent(content: SiteContent | undefined | null): EditableSiteContent {
  return {
    hero: content?.hero ?? DEFAULT_HERO,
    pillars: content?.pillars && content.pillars.length > 0 ? content.pillars : DEFAULT_PILLARS,
    visionHero: content?.visionHero ?? DEFAULT_VISION_HERO,
    popup: content?.popup ?? DEFAULT_POPUP,
  };
}

export function useSiteContent(): EditableSiteContent {
  const { data } = useGetSiteContent({
    // @ts-ignore - generated hook option typing requires queryKey but it is supplied internally
    query: { retry: false, staleTime: 60_000 },
  });
  return mergeContent(data);
}

/** The founder's pitch video, or null when none is published. */
export function usePitchVideo(): PitchVideo | null {
  const { data } = useGetSiteContent({
    // @ts-ignore - generated hook option typing requires queryKey but it is supplied internally
    query: { retry: false, staleTime: 60_000 },
  });
  return data?.pitchVideo ?? null;
}

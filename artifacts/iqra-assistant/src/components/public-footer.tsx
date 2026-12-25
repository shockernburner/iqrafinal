import { Link } from "wouter";
import { isStoreApp } from "@/lib/in-app";
import { SHOW_DONATIONS } from "@/lib/donations-visibility";

const GOOGLE_PLAY_URL = "https://play.google.com/store/apps/details?id=live.iqra.app";

// Hidden inside the Android app, which already came from Google Play, and the iOS app, which may not point to another store.
function GetOnGooglePlay() {
  if (isStoreApp()) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-5 px-4 mb-6" data-testid="section-google-play">
      <a href={GOOGLE_PLAY_URL} target="_blank" rel="noopener noreferrer" className="hidden sm:block" aria-hidden="true" tabIndex={-1}>
        <img src="/google-play-qr.svg" alt="" width={104} height={104} className="rounded-md border border-border/50 bg-white" />
      </a>
      <div className="text-center sm:text-left">
        <p className="font-serif text-lg text-foreground">Get IQRA on Google Play</p>
        <p className="text-sm text-muted-foreground mb-2 hidden sm:block">Scan with your phone's camera or follow the link to carry source-grounded guidance wherever you go.</p>
        <a
          href={GOOGLE_PLAY_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block rounded-md bg-foreground px-4 py-2 text-sm font-semibold text-background hover:bg-foreground/90"
          data-testid="link-google-play"
        >
          Get it on Google Play
        </a>
      </div>
    </div>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-border/50 py-8">
      <GetOnGooglePlay />
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground mb-3 px-4">
        {SHOW_DONATIONS && (
          <>
            <Link href="/corporate-sponsors" className="hover:text-primary hover:underline">Corporate Sponsors</Link>
            <Link href="/donors" className="hover:text-primary hover:underline">Our Donors</Link>
          </>
        )}
        <Link href="/privacy" className="hover:text-primary hover:underline">Privacy Policy</Link>
        <Link href="/terms" className="hover:text-primary hover:underline">Terms of Service</Link>
        <a href="mailto:donation@iqra.live,investor@iqra.live" className="hover:text-primary hover:underline">Contact</a>
      </div>
      <p className="text-center text-sm text-muted-foreground px-4">
        &copy; {new Date().getFullYear()} IQRA.LIVE — Built to serve and unite one Muslim Ummah first.
      </p>
    </footer>
  );
}

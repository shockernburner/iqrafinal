import { ReactNode, useState } from "react";
import { Link } from "wouter";
import { Building2, FileText, HandHeart, Home, LogIn, LogOut, Mail, Menu, Shield, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useOptionalAuth } from "@/hooks/use-auth";
import logoPng from "@/assets/logo.png";
import { SHOW_DONATIONS } from "@/lib/donations-visibility";

// Header for pages outside the signed-in app: the logo at top left leads
// home ("/" shows the landing page signed out, the chat signed in), and a
// menu button at top right opens the site's links on every screen size.
// `children` are page actions, shown beside the menu button from sm up.
export function PublicHeader({ children, width = "max-w-5xl" }: { children?: ReactNode; width?: string }) {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  const item = "w-full inline-flex items-center gap-3 h-11 px-3 rounded-md text-sm font-medium text-foreground/80 hover:bg-muted hover:text-foreground transition-colors";

  return (
    <header className={`w-full flex items-center gap-3 ${width} mx-auto px-4 sm:px-6 py-4 sm:py-6`}>
      <Link href="/" className="flex items-center gap-3" aria-label="IQRA home" data-testid="link-logo-home">
        <img src={logoPng} alt="IQRA" className="w-9 h-9 rounded-full shadow-sm" />
        <span className="font-serif text-xl font-semibold text-foreground">
          IQRA<span className="text-primary">.</span>
        </span>
      </Link>
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        {children && <nav className="hidden sm:flex items-center gap-2 sm:gap-3">{children}</nav>}
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Open menu" data-testid="button-open-menu">
              <Menu className="w-5 h-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="flex flex-col gap-1 pt-12">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <Link href="/" className={item} onClick={close}>
              <Home className="w-4 h-4" /> {user?.legalAccepted ? "Chat" : "Home"}
            </Link>
            {!user && (
              <>
                <Link href="/login" className={item} onClick={close} data-testid="link-menu-login">
                  <LogIn className="w-4 h-4" /> Sign in
                </Link>
                <Link href="/register" className={item} onClick={close} data-testid="link-menu-register">
                  <UserPlus className="w-4 h-4" /> Create account
                </Link>
              </>
            )}
            {SHOW_DONATIONS && (
              <>
                <Link href="/donors" className={item} onClick={close}>
                  <HandHeart className="w-4 h-4" /> Our Donors
                </Link>
                <Link href="/corporate-sponsors" className={item} onClick={close}>
                  <Building2 className="w-4 h-4" /> Corporate Sponsors
                </Link>
              </>
            )}
            <Link href="/terms" className={item} onClick={close}>
              <FileText className="w-4 h-4" /> Terms of Service
            </Link>
            <Link href="/privacy" className={item} onClick={close}>
              <Shield className="w-4 h-4" /> Privacy Policy
            </Link>
            <a href="mailto:contact@iqra.live" className={item} onClick={close}>
              <Mail className="w-4 h-4" /> Contact
            </a>
            {user && auth && (
              <button type="button" className={item} onClick={() => { close(); auth.logout(); }}>
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            )}
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}

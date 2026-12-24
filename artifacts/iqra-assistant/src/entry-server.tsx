import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Router as WouterRouter } from "wouter";
import Landing from "@/pages/landing";
import Login from "@/pages/login";
import Register from "@/pages/register";
import Donors from "@/pages/donors";
import CorporateSponsors from "@/pages/corporate-sponsors";
import Terms from "@/pages/terms";
import Privacy from "@/pages/privacy";
import ForgotPassword from "@/pages/forgot-password";
import ResetPassword from "@/pages/reset-password";
import { SHOW_DONATIONS } from "@/lib/donations-visibility";
import "./index.css";

export interface PrerenderedRoute {
  path: string;
  outFile: string;
  title: string;
  description: string;
  robots: string;
  canonicalPath: string;
  Component: () => ReactElement;
}

// Anonymous, JS-free-friendly routes that get a build-time prerendered
// static HTML shell (see scripts/prerender.mjs). Authenticated routes
// (chat, donate, admin) depend on live session/data fetches and are
// intentionally left to render purely client-side.
export const PRERENDER_ROUTES: PrerenderedRoute[] = [
  {
    path: "/",
    outFile: "index.html",
    title: "IQRA — Islamic Q&A on Halal Finance, Zakat & Ethics",
    description:
      "Ask Islamic questions on halal finance, zakat, work and ethics, and get answers grounded in traditional Islamic texts, in your own language. Try it free.",
    robots: "index, follow",
    canonicalPath: "/",
    Component: Landing,
  },
  {
    path: "/login",
    outFile: "login/index.html",
    title: "Sign In — IQRA",
    description:
      "Sign in to your IQRA account to continue your conversations on Islamic ethics and leadership.",
    robots: "noindex, follow",
    canonicalPath: "/login",
    Component: Login,
  },
  {
    path: "/register",
    outFile: "register/index.html",
    title: "Create Account — IQRA",
    description:
      "Create a free IQRA account to start receiving guidance rooted in traditional Islamic ethics and leadership texts.",
    robots: "noindex, follow",
    canonicalPath: "/register",
    Component: Register,
  },
  // Hidden from the public site for now (see lib/donations-visibility.ts).
  ...(SHOW_DONATIONS
    ? [
      {
        path: "/donors",
        outFile: "donors/index.html",
        title: "Our Donors — IQRA",
        description:
          "The generous donors whose support pays for IQRA's free questions, as we work towards making IQRA free for every seeker.",
        robots: "index, follow",
        canonicalPath: "/donors",
        Component: Donors,
      },
      {
        path: "/corporate-sponsors",
        outFile: "corporate-sponsors/index.html",
        title: "Our Corporate Sponsors — IQRA",
        description:
          "The organisations whose sponsorship pays for IQRA's free questions, as we work towards making IQRA free for every seeker.",
        robots: "index, follow",
        canonicalPath: "/corporate-sponsors",
        Component: CorporateSponsors,
      },
    ]
    : []),
  {
    path: "/terms",
    outFile: "terms/index.html",
    title: "Terms of Service — IQRA",
    description: "The terms that govern your use of IQRA.",
    robots: "index, follow",
    canonicalPath: "/terms",
    Component: Terms,
  },
  {
    path: "/privacy",
    outFile: "privacy/index.html",
    title: "Privacy Policy — IQRA",
    description: "How IQRA collects, uses, and protects your data.",
    robots: "index, follow",
    canonicalPath: "/privacy",
    Component: Privacy,
  },
  {
    path: "/forgot-password",
    outFile: "forgot-password/index.html",
    title: "Reset Password — IQRA",
    description: "Request a password reset link for your IQRA account.",
    robots: "noindex, follow",
    canonicalPath: "/forgot-password",
    Component: ForgotPassword,
  },
  {
    path: "/reset-password",
    outFile: "reset-password/index.html",
    title: "Set a New Password — IQRA",
    description: "Choose a new password for your IQRA account.",
    robots: "noindex, follow",
    canonicalPath: "/reset-password",
    Component: ResetPassword,
  },
];

export function renderRoute(route: PrerenderedRoute) {
  const queryClient = new QueryClient();
  const { Component } = route;

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base="" ssrPath={route.path}>
          <Component />
        </WouterRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

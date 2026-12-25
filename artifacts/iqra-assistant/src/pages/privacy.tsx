import { useSeo } from "@/hooks/use-seo";
import { LegalDisclaimerBanner, LegalFooter, PRIVACY_LAST_UPDATED } from "@/components/legal-shared";
import { PublicPage } from "@/components/public-page";

export default function Privacy() {
  useSeo({
    title: "Privacy Policy — IQRA",
    description: "How IQRA collects, uses, and protects your data.",
    robots: "index, follow",
    canonicalPath: "/privacy",
  });

  return (
    <PublicPage width="max-w-3xl">

      <main className="max-w-3xl mx-auto px-4 py-10">
        <h1 className="font-serif text-3xl font-bold mb-2">Privacy Policy</h1>
        <p className="text-sm text-muted-foreground mb-8">Last updated: {PRIVACY_LAST_UPDATED}</p>

        <LegalDisclaimerBanner />

        <div className="prose-legal text-sm leading-relaxed space-y-6">
          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">1. Who we are</h2>
            <p>
              IQRA ("we", "us", or "our") operates the IQRA service. This Privacy
              Policy explains what personal data we collect, how we use it, and the choices you have.
              For any privacy question, contact us at{" "}
              <a href="mailto:contact@iqra.live" className="text-primary hover:underline">
                contact@iqra.live
              </a>.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">2. What data we collect</h2>
            <ul className="list-disc pl-6 mt-2 space-y-1">
              <li><span className="font-medium">Account information</span> — your name and email address. If you register with email and password, we also store a securely hashed password.</li>
              <li><span className="font-medium">Google sign-in information</span> — if you choose "Continue with Google", Google shares your name, email address, profile picture, and a unique Google account identifier with us. We use these only to create and sign in to your account. We do not receive your Google password, and no password is stored for accounts that sign in with Google.</li>
              <li><span className="font-medium">Apple sign-in information</span> — if you choose "Continue with Apple", Apple shares a unique Apple account identifier and your email address with us, and your name the first time you sign in. If you choose Hide My Email, Apple gives us a private relay address that forwards to you. We use these only to create and sign in to your account. We do not receive your Apple password.</li>
              <li><span className="font-medium">Conversations</span> — the messages you send and the responses generated for you, stored so you can revisit your reflections.</li>
              <li><span className="font-medium">Payment information</span> — when you buy a pack or donate, our payment provider (Stripe on the website, Google Play in the Android app, Apple in the iPhone app) processes your payment; we receive confirmation details, such as the pack bought and an order number, but never your card number.</li>
              <li><span className="font-medium">Visitor questions</span> — if you ask questions without an account, we keep a random visitor ID (in a cookie and in your browser's storage) and a salted hash of your IP address, to count your free questions and prevent abuse. We do not store the questions or answers of visitors.</li>
              <li><span className="font-medium">Answer reports</span> — if you report an answer, we store the question, the answer, the reason you chose and any note you add, linked to your account if you are signed in. The IQRA team reads them by email to improve answers.</li>
              <li><span className="font-medium">Usage and technical data</span> — basic logs (such as timestamps and error information) needed to operate and secure the Service.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">3. How we use your data</h2>
            <ul className="list-disc pl-6 mt-2 space-y-1">
              <li>To provide, maintain, and secure the Service, including signing you in with email and password, with Google or with Apple;</li>
              <li>To generate responses to your questions and keep your conversation history;</li>
              <li>To read a file you attach to a question. The file is held in memory only while the answer is made, then discarded: we never store it. Your history keeps only its name;</li>
              <li>To hear and answer you in a voice call. Your recording and the spoken answer are held in memory only while the answer is made, then discarded: we never store them. Your history keeps only the words IQRA heard and its answer;</li>
              <li>To process voluntary donations;</li>
              <li>To send you essential transactional emails (for example, a welcome message, a donation acknowledgement, or a password-reset link);</li>
              <li>To comply with legal obligations and enforce our Terms.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">4. Third-party processors</h2>
            <p>We rely on a small number of trusted providers who process data on our behalf:</p>
            <ul className="list-disc pl-6 mt-2 space-y-1">
              <li><span className="font-medium">Anthropic (AI, via Replit AI Integrations):</span> receives the content of your messages, and any file you attach to a question, in order to generate responses. It does not receive your account credentials.</li>
              <li><span className="font-medium">Google Cloud (speech):</span> in a voice call, receives your recording to turn it into text, and IQRA's answer to read it aloud.</li>
              <li><span className="font-medium">PostgreSQL database host:</span> securely stores your account, conversations, and related records.</li>
              <li><span className="font-medium">Replit (hosting &amp; file storage):</span> runs the application and stores uploaded knowledge-base files.</li>
              <li><span className="font-medium">Stripe (payments):</span> processes pack purchases and donations on the website. We do not store your card details.</li>
              <li><span className="font-medium">Google Play (payments in the Android app):</span> processes pack purchases made in the app. Google's use of your data is governed by the{" "}
                <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Google Privacy Policy</a>.</li>
              <li><span className="font-medium">Apple (payments in the iPhone app):</span> processes pack purchases made in the app through the App Store. Apple's use of your data is governed by the{" "}
                <a href="https://www.apple.com/legal/privacy/" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Apple Privacy Policy</a>.</li>
              <li><span className="font-medium">Google (sign-in):</span> if you choose to sign in with Google, Google authenticates you and shares your basic profile information with us. Google's use of your data is governed by the{" "}
                <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Google Privacy Policy</a>.</li>
              <li><span className="font-medium">Apple (sign-in):</span> if you choose to sign in with Apple, Apple authenticates you and shares your account identifier and email address with us. Apple's use of your data is governed by the{" "}
                <a href="https://www.apple.com/legal/privacy/" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Apple Privacy Policy</a>.</li>
              <li><span className="font-medium">Resend (email):</span> delivers transactional emails such as welcome, donation, and password-reset messages.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">5. Data storage and security</h2>
            <p>
              Data is transmitted over encrypted connections (HTTPS) and stored with access controls.
              Passwords are stored only as salted hashes and are never kept in plain text; password-reset
              links are single-use and expire after one hour. If you sign in with Google or Apple, authentication
              is handled by them and we store no password for your account. No method of
              transmission or storage is completely secure, but we take reasonable measures to protect
              your information.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">6. Your rights</h2>
            <p>
              Depending on where you live, you may have the right to access, correct, export, or delete
              your personal data, and to object to or restrict certain processing. To exercise any of
              these rights, contact us at{" "}
              <a href="mailto:contact@iqra.live" className="text-primary hover:underline">
                contact@iqra.live
              </a>. You can delete your account and its data yourself at any time, from the menu (Delete account)
              or at{" "}
              <a href="/delete-account" className="text-primary hover:underline">
                iqra.live/delete-account
              </a>. If you signed in
              with Google, you can additionally revoke IQRA's access at any time from your Google
              Account settings (Security → Third-party apps &amp; services). If you signed in with Apple,
              you can stop using Sign in with Apple for IQRA from your Apple Account settings.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">7. Cookies</h2>
            <p>
              We use two essential cookies: an httpOnly session cookie that keeps you signed in, and,
              if you ask questions without an account, a visitor cookie that counts your free questions.
              They are required for the Service to function and are not used for advertising or
              third-party tracking.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">8. Children</h2>
            <p>
              The Service is not directed to children under 13. We do not knowingly collect personal
              data from children under 13. If you believe a child has provided us with personal data,
              contact us and we will delete it.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">9. Data retention</h2>
            <p>
              We retain your data for as long as your account is active or as needed to provide the
              Service, and thereafter only as required to comply with legal obligations, resolve
              disputes, and enforce our agreements.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">10. Changes to this policy</h2>
            <p>
              We may update this Privacy Policy from time to time. When we make material changes, we
              will update the "Last updated" date and may ask you to review and re-accept it the next
              time you use the Service.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold mb-2">11. Contact</h2>
            <p>
              For any privacy question or request, email us at{" "}
              <a href="mailto:contact@iqra.live" className="text-primary hover:underline">
                contact@iqra.live
              </a>.
            </p>
          </section>
        </div>

        <LegalFooter />
      </main>
    </PublicPage>
  );
}

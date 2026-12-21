# ShamelaGPT, and what it means for IQRA's free tier

Checked on 21 December 2026, by visiting shamelagpt.com as a guest and reading its Google Play listing. Web search found no third-party coverage, pricing page or app store reviews, so everything here comes from those two first-party sources.

## What ShamelaGPT offers

| | ShamelaGPT | IQRA |
|---|---|---|
| Price | **Free for everyone**, paid for by optional donations ("ShamelaGPT is free for everyone. Your support helps keep it that way." on [shamelagpt.com](https://shamelagpt.com/)). No pricing page; the Play listing says "optional donations keep the app free for everyone" ([Play](https://play.google.com/store/apps/details?id=com.shamelagpt.android)) | 5 free questions, then 1 free question a day on a lighter model; packs from $14.99 for 20 questions |
| Sign-up | Not needed: "Continue as Guest" gives **10 requests** ("Guest mode · 10 requests left" in [/chat](https://shamelagpt.com/chat)). Signing in saves chats | Account required |
| Photos and files | **Free** "OCR fact-check: scan screenshots or photos to verify quotes" ([Play](https://play.google.com/store/apps/details?id=com.shamelagpt.android)). The web chat has no attach button | Paid: file credits plus a bought question |
| Voice | **Free** voice *input* (dictation) in English or Arabic, a mic button in the composer ([/chat](https://shamelagpt.com/chat), [Play](https://play.google.com/store/apps/details?id=com.shamelagpt.android)). No spoken answers or voice calls seen | Paid two-way voice calls (speech in, spoken answer out) |
| Modes | Research, Fact Check, Kids ("soon") ([/chat](https://shamelagpt.com/chat)) | One mode |
| Languages | English and Arabic named; site switches language ([Play](https://play.google.com/store/apps/details?id=com.shamelagpt.android), [/about](https://shamelagpt.com/about)) | Answers in the language the user writes in |
| Source | Built on the Shamela.ws library ([/about](https://shamelagpt.com/about)) | Own knowledge base of 424+ books, with page citations |
| Apps | Android (**1K+ installs**, updated 27 Nov 2026, publisher Creatrixe Solutions Limited) and iOS ([Play](https://play.google.com/store/apps/details?id=com.shamelagpt.android)) | Web PWA; Android and iOS coming |
| Business model | "API-first" platform for developers and institutions ([/about](https://shamelagpt.com/about)) | Packs plus a partner API |

Not verified: whether signed-in ShamelaGPT users have a daily cap, which AI model it uses, and what its iOS listing says.

## Look and feel

ShamelaGPT and IQRA look alike: both use dark green, cream and gold with a serif headline, a gold "Donate Now" button and suggested-question cards. ShamelaGPT's home page also quotes **"Seek knowledge from the cradle to the grave."**, the same line as IQRA's chat headline. It is a well-known saying, but with the same colours it makes the two products easy to confuse. A visitor who has seen both may think one copied the other, which works against "winning without comparison".

## Recommendation

1. **Keep files and voice calls paid only**, as `docs/PRICING.md` already decided. They cost real money per use (a file is up to 5 credits of Sonnet reading; a call is speech-to-text, Sonnet and text-to-speech), and the 5 free questions exist to show answer quality, which text does.
2. **But don't let a competitor's free features make IQRA look stingy.** The cheap parts can be free:
   - **Voice typing** (the phone's own dictation, or the browser's speech recognition into the text box) costs IQRA nothing and matches ShamelaGPT's free mic. Keep the paid *call* (spoken answers) as the premium.
   - Optionally **one free photo question**, inside the 5, so people can try "is this quote real?". Only do this if `docs/pricing_calc.py` still passes with it.
3. **Price per question is IQRA's weak spot.** Against a free product, $14.99 is a large first payment ($0.75 a question). Two options to check in `docs/pricing_calc.py` before changing anything:
   - a **starter pack**, for example 5 questions for $4.99 (after 30% store fee and 20% VAT about $2.91 is left, against at most $0.35 of Sonnet cost);
   - lean on **what free can't buy**: longer Sonnet answers with book-page citations, spoken answers, and answers in any language.
4. **Make IQRA look like itself.** Change the chat headline (it's the same line ShamelaGPT uses) and consider a colour or type change so the two aren't confused. Do this before the store screenshots are made for Android and iOS.
5. **Guest mode** (a few questions before sign-up) is how ShamelaGPT gets people in. Worth considering for the app stores, where a sign-up wall loses many installs.

# Transactly

## Live demo
Try it without an account: **https://transactly-demo.vercel.app** and click "Bekijk demo". You are signed in as a shared demo user with 100% fictional data (names, addresses and companies are invented). The demo runs in a restricted mode: no settings or API keys, no real emails, no AI calls, and the data is reset every night at 03:00 (Europe/Amsterdam). How it works, the isolation checks and the setup: [docs/demo.md](docs/demo.md).

![Landing page with the demo button](docs/screenshots/landing-demo-button.png)

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## What's new: reliable deadlines
- **Conditions table** with deadline, extension (`extended_until`) and status (open, vervuld, verlopen, ingeroepen); defaults are created when a deal enters Koopakte and stay editable.
- **Deadline guard** on every deal: conditions, 3-working-day bedenktijd, waarborgsom, notary date and transfer date, with reminders at 5, 2 and 1 working days in the dashboard and the daily digest.
- **One metrics layer** (`src/lib/metrics.ts`) for Pipeline, Overzicht and Kantoor, so the numbers agree. Definitions: [docs/data-dictionary.md](docs/data-dictionary.md).
- **"Vandaag doen"**: one alert per deal, max 5 shown, ranked by deadline, money, days idle.
- **Drafts, never auto-sent**: stage updates to buyer and seller, document reminders, viewing feedback requests. The agent approves; in demo mode nothing is sent. A printable weekly seller report per deal.
- Mocked integrations (WeFact, Realworks, match alerts) are labelled "demo-koppeling".

Tests: `npm test` (dates, deadlines, metrics, alerts, drafts), `E2E_BASE_URL=... npm run test:e2e` (needs the seeded demo).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

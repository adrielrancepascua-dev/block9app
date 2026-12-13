This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Native Android App + Widget

This repo now includes a Capacitor Android shell and a home-screen widget that shows today's schedule.

- Full setup guide: [MOBILE_APP_WIDGET_GUIDE.md](MOBILE_APP_WIDGET_GUIDE.md)
- Widget data API: `/api/widget/today-schedule`

Useful commands:

```bash
npm run cap:sync:android
npm run android:open
```

## Installing the app

Share **https://block9app.vercel.app/get** with classmates. That page works out the device and shows the right path:
one-tap Install on Android Chrome and desktop, the Share → Add to Home Screen steps on iPhone, an "Open in Chrome"
button when the link was opened inside Messenger or Facebook (those browsers can't install), and a QR code on a computer.

The in-app install banner shows only on the home screen, only when it can actually help, and closing it hides it
for 30 days on that device. Settings → The app always has Install and Share with classmates.

## Appwrite

The backend is the Appwrite Cloud project `6b1e2431000548947da0` (Singapore). Its endpoint and project id live in
`src/utils/appwrite-config.ts`; they are public and safe in the browser.

Database `block9` has these tables: `profiles` (row id = user id), `schedules`, `attendance`, `freedom_wall`,
`freedom_wall_reactions`, `freedom_wall_clear_votes`, `chat_messages`, `chat_rooms` (one row, `global`) and
`announcements`. Uploads go to the `profile-media` bucket (the free plan allows one bucket).

Admins are accounts with the `admin` label (Appwrite console → Auth → the user → Labels). Only admins can add classes,
post announcements, clear the wall or delete other people's notes and messages. Labels can't be set from the app.

Sign-up asks for the class code in `SECTION_SECRET_CODE` (default `BLOCK9_2026`). Google sign-in needs the Google
provider turned on in Appwrite (Auth → Settings → Google).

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

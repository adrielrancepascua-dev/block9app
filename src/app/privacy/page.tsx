import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy · Block 9",
};

const sections: { title: string; body: string[] }[] = [
  {
    title: "What Block 9 is",
    body: [
      "Block 9 is a small app for one class section: the class schedule, announcements, a freedom wall and a group chat. It is run by a student in the section, not by a company or the school.",
    ],
  },
  {
    title: "What we store",
    body: [
      "Your account: your name, email address and password (stored hashed by our backend, never readable by us). If you sign in with Google, we receive only your name, email address and profile picture from Google.",
      "What you add: notes you pin on the freedom wall, hearts, chat messages, photos you upload, and whether you said you're going to class on a given day.",
    ],
  },
  {
    title: "Who can see it",
    body: [
      "Classmates signed in to Block 9 can see your name, profile photo, wall notes (unless posted anonymously), chat messages and class attendance answers. Admins (the class rep) can edit the schedule, post announcements and remove wall notes.",
      "We do not sell your data, show ads, or share it with anyone outside the app.",
    ],
  },
  {
    title: "Where it's kept",
    body: [
      "Data is stored with Appwrite Cloud (Singapore region), which hosts the app's database, sign-in and uploaded files. The website is served by Vercel. Both act only as service providers.",
    ],
  },
  {
    title: "Deleting your data",
    body: [
      "You can delete your own wall notes and change your name and photos in the app at any time. To delete your whole account and everything in it, message the admin in the Block 9 chat or use the support email shown on the Google sign-in screen, and it will be removed.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-[100dvh] w-full max-w-2xl px-5 py-10 text-[var(--ink)] sm:py-14">
      <p className="text-sm font-semibold text-[var(--accent-text)]">Block 9</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">Privacy policy</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Last updated December 13, 2026</p>

      <div className="mt-8 space-y-7">
        {sections.map((section) => (
          <section key={section.title}>
            <h2 className="text-lg font-semibold">{section.title}</h2>
            {section.body.map((paragraph) => (
              <p key={paragraph} className="mt-2 leading-relaxed text-[var(--muted)]">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>

      <Link href="/" className="mt-10 inline-flex text-sm font-semibold text-[var(--accent-text)] underline underline-offset-4">
        Back to Block 9
      </Link>
    </main>
  );
}

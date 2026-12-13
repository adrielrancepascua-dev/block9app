import { account } from "@/utils/appwrite";
import type { TourStep } from "@/components/Tour";

const key = (userId: string) => `block9-tour-v1-${userId}`;

/** True when this person still needs the first-run tour. Checks this device, then their account (other devices). */
export async function needsTour(userId: string): Promise<boolean> {
  if (localStorage.getItem(key(userId))) return false;
  try {
    const prefs = await account.getPrefs<{ tourDone?: boolean }>();
    if (prefs.tourDone) {
      localStorage.setItem(key(userId), "1");
      return false;
    }
  } catch {
    // Offline or prefs unavailable: fall back to this device only.
  }
  return true;
}

export async function markTourDone(userId: string) {
  localStorage.setItem(key(userId), "1");
  try {
    const prefs = await account.getPrefs();
    await account.updatePrefs({ prefs: { ...prefs, tourDone: true } });
  } catch {
    // Not worth bothering anyone about.
  }
}

export function todayTourSteps({ firstName, isAdmin }: { firstName?: string; isAdmin: boolean }): TourStep[] {
  const steps: TourStep[] = [
    {
      title: `Welcome to Block 9${firstName ? `, ${firstName}` : ""}!`,
      body: "Everything for our section in one place: classes, announcements, the wall and the group chat. Here's a 30-second look around.",
    },
    {
      target: ["announcements", "greeting"],
      title: "Announcements",
      body: "When the class rep posts something important, it pins right here at the top of Today. Tap the × once you've read it.",
    },
    {
      target: ["next-up"],
      title: "Your next class",
      body: "The subject, room and time of whatever's next, with a countdown. It turns green while the class is happening.",
    },
    {
      target: ["rsvp"],
      optional: true,
      title: "Going or not?",
      body: "One tap covers the whole day. Classmates can see who's coming, and you can change your answer anytime.",
    },
    {
      target: ["day-list"],
      optional: true,
      title: "The whole day",
      body: "Every class on that day, in order, so you know what's after the next one.",
    },
    {
      target: ["week"],
      title: "This week",
      body: "Dots mark days with classes. Tap a day to see its schedule, or open Month for the full calendar.",
    },
    {
      target: ["nav-wall"],
      title: "Freedom Wall",
      body: "A big board of sticky notes for the whole class. Pin a note, drag around to explore, heart the good ones.",
    },
    {
      target: ["nav-chat"],
      title: "Chat",
      body: "The Block 9 group chat, live. The badge shows how many messages you missed.",
    },
    {
      target: ["nav-me"],
      title: "Me",
      body: "Your name, profile photo, header photo and light or dark mode. You can replay this tour from here too.",
    },
  ];
  if (isAdmin) {
    steps.push({
      target: ["admin-actions"],
      optional: true,
      title: "Admin tools",
      body: "Only admins see these. The megaphone posts an announcement; + adds a class, which can repeat weekly.",
    });
  }
  steps.push({
    title: "You're all set",
    body: "Add Block 9 to your home screen so it opens like an app. See you in class!",
  });
  return steps;
}

// Public project settings. Safe to ship to the browser.
export const APPWRITE_ENDPOINT = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT || "https://sgp.cloud.appwrite.io/v1";
export const APPWRITE_PROJECT_ID = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID || "6b1e2431000548947da0";
export const DATABASE_ID = "block9";
// The free plan allows one bucket, so every upload lives here, told apart by file id prefix.
export const MEDIA_BUCKET = "profile-media";
// Google is enabled in Appwrite (Auth → Social providers → Google). Set NEXT_PUBLIC_GOOGLE_SIGN_IN=off to hide it.
export const GOOGLE_SIGN_IN_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN !== "off";

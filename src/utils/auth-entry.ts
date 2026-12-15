/**
 * Where to send someone who isn't signed in: straight to sign-up on a phone that has never
 * signed in, or to sign-in if someone already used Block 9 here.
 */
export function signedOutPath() {
  if (typeof window === "undefined") return "/register";
  return localStorage.getItem("block9-login-method") ? "/login" : "/register";
}

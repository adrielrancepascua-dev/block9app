"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock, MessageCircle, StickyNote } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useUnread } from "@/utils/use-unread";

const HIDDEN_ON = new Set(["/login", "/register", "/welcome", "/get", "/forgot", "/reset", "/privacy"]);

function Avatar({ url, name, size }: { url?: string | null; name: string; size: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--accent)] font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        (name.charAt(0) || "S").toUpperCase()
      )}
    </span>
  );
}

function Badge({ count, dot }: { count?: number; dot?: boolean }) {
  if (dot) {
    return <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#e5484d] ring-2 ring-[var(--surface)]" aria-hidden="true" />;
  }
  if (!count) return null;
  return (
    <span
      className="absolute -top-1.5 -right-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#e5484d] px-1 text-[10px] font-bold text-white tabular-nums ring-2 ring-[var(--surface)]"
      aria-hidden="true"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export default function Navbar() {
  const pathname = usePathname();
  const { user, profile } = useAuth();
  const unread = useUnread(user?.id);

  if (!user || HIDDEN_ON.has(pathname) || (profile && profile.name_confirmed !== true)) return null;

  const name = profile?.name?.trim() || "";
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const items: { href: string; label: string; icon: React.ReactNode; badge: React.ReactNode; a11y?: string; tour?: string }[] = [
    { href: "/", label: "Today", icon: <CalendarClock className="h-[1.3rem] w-[1.3rem]" strokeWidth={1.9} />, badge: null },
    {
      href: "/freedom-wall",
      label: "Wall",
      tour: "nav-wall",
      icon: <StickyNote className="h-[1.3rem] w-[1.3rem]" strokeWidth={1.9} />,
      badge: unread.wall > 0 ? <Badge dot /> : null,
      a11y: unread.wall > 0 ? `, ${unread.wall} new` : "",
    },
    {
      href: "/chat",
      label: "Chat",
      tour: "nav-chat",
      icon: <MessageCircle className="h-[1.3rem] w-[1.3rem]" strokeWidth={1.9} />,
      badge: <Badge count={unread.chat} />,
      a11y: unread.chat > 0 ? `, ${unread.chat} unread` : "",
    },
    { href: "/settings", label: "Me", icon: null, badge: null, tour: "nav-me" },
  ];

  return (
    <>
      <nav
        aria-label="Main"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--line)] bg-[var(--nav)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      >
        <div className="mx-auto flex max-w-lg items-stretch justify-around px-2">
          {items.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                data-tour={item.tour}
                aria-current={active ? "page" : undefined}
                aria-label={`${item.label}${item.a11y ?? ""}`}
                className="flex min-h-[64px] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-transform active:scale-[0.94]"
              >
                <span
                  className={`relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ${
                    active ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--muted)]"
                  }`}
                >
                  {item.icon ?? (
                    <span className={`rounded-full ${active ? "ring-2 ring-[var(--accent-text)] ring-offset-1 ring-offset-[var(--surface)]" : ""}`}>
                      <Avatar url={profile?.avatar_url} name={name} size={24} />
                    </span>
                  )}
                  {item.badge}
                </span>
                <span className={active ? "text-[var(--accent-text)]" : "text-[var(--muted)]"}>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <nav aria-label="Main" className="sticky top-0 z-40 hidden border-b border-[var(--line)] bg-[var(--nav)] backdrop-blur-xl md:block">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6">
          <Link href="/" className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-[var(--ink)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon-192.png" alt="" className="h-8 w-8 rounded-[0.6rem]" />
            Block 9
          </Link>

          <div className="flex items-center gap-1">
            {items.slice(0, 3).map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-tour={item.tour}
                  aria-current={active ? "page" : undefined}
                  aria-label={`${item.label}${item.a11y ?? ""}`}
                  className={`relative flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                    active ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--muted)] hover:bg-[var(--quiet)] hover:text-[var(--ink)]"
                  }`}
                >
                  <span className="relative">
                    {item.icon}
                    {item.badge}
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>

          <Link
            href="/settings"
            data-tour="nav-me"
            aria-current={isActive("/settings") ? "page" : undefined}
            className={`flex items-center gap-3 rounded-full py-1 pr-1 pl-3 transition-colors ${
              isActive("/settings") ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--quiet)]"
            }`}
          >
            <span className="text-right leading-tight">
              <span className="block text-sm font-semibold text-[var(--ink)]">{name}</span>
              <span className="block text-xs text-[var(--muted)]">{profile?.role === "admin" ? "Admin" : "Student"}</span>
            </span>
            <Avatar url={profile?.avatar_url} name={name} size={36} />
          </Link>
        </div>
      </nav>
    </>
  );
}

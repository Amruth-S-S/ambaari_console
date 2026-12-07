"use client";

import { useAuth } from "@/context/AuthContext";
import { useMobileNav } from "@/components/MobileNav";
import styles from "./Navbar.module.css";

export default function Navbar({ title }: { title: string }) {
  const { user, logout } = useAuth();
  const mobileNav = useMobileNav();
  if (!user) return null;

  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <header className={styles.bar}>
      <div className={styles.left}>
        {/* Phone-only: opens the sidebar drawer. */}
        <button
          type="button"
          className={styles.menuBtn}
          onClick={mobileNav.toggle}
          aria-label="Open menu"
          aria-expanded={mobileNav.open}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
          </svg>
        </button>
        <div className={styles.title}>{title}</div>
      </div>
      <div className={styles.right}>
        <div className={styles.user} title={`${user.name} · ${user.email}`}>
          <div className={styles.avatar}>{initials}</div>
          <div className={styles.meta}>
            <span className={styles.name}>{user.name}</span>
            <span className={styles.email}>{user.email}</span>
          </div>
        </div>
        <button className={styles.logout} onClick={logout} aria-label="Log out" title="Log out">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={styles.logoutIcon}>
            <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className={styles.logoutText}>Log out</span>
        </button>
      </div>
    </header>
  );
}

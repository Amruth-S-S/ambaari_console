"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";

// Open/closed state of the phone-size navigation drawer. The ☰ button lives
// in <Navbar> (rendered by each page) and the drawer is <Sidebar> (rendered
// by the dashboard layout), so the state is shared through this context.
type MobileNav = { open: boolean; setOpen: (v: boolean) => void; toggle: () => void };

const Ctx = createContext<MobileNav>({ open: false, setOpen: () => {}, toggle: () => {} });

export function MobileNavProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Navigating closes the drawer.
  useEffect(() => setOpen(false), [pathname]);

  // Esc closes it, and the page behind doesn't scroll while it's open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return <Ctx.Provider value={{ open, setOpen, toggle: () => setOpen((o) => !o) }}>{children}</Ctx.Provider>;
}

export const useMobileNav = () => useContext(Ctx);

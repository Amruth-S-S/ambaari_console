"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import Sidebar from "@/components/Sidebar";
import { MobileNavProvider } from "@/components/MobileNav";
import MobileTableLabels from "@/components/MobileTableLabels";
import styles from "./dashboard.module.css";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) {
    return <div className={styles.loading}>Loading…</div>;
  }

  return (
    <MobileNavProvider>
      <MobileTableLabels />
      <div className={styles.shell}>
        <Sidebar />
        <div className={styles.main}>{children}</div>
      </div>
    </MobileNavProvider>
  );
}

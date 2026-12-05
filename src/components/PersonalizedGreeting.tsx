"use client";

import { useEffect, useState } from "react";
import { formatPersonalizedGreeting } from "@/lib/greeting";

interface PersonalizedGreetingProps {
  fullName: string;
}

export function PersonalizedGreeting({ fullName }: PersonalizedGreetingProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const updateNow = () => setNow(new Date());

    // Refresh regularly so time-of-day boundary transitions (5 AM, 12 PM, 5 PM) update automatically.
    const intervalId = window.setInterval(updateNow, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        updateNow();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  return (
    <h1
      suppressHydrationWarning
      className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
      data-testid="dashboard-greeting"
    >
      {formatPersonalizedGreeting(fullName, now)}
    </h1>
  );
}

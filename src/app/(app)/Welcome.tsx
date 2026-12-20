"use client";

import { useEffect } from "react";
import { confetti } from "@/components/Celebrate";

/** Fires confetti once after onboarding, then cleans the URL. */
export function Welcome() {
  useEffect(() => {
    const t = setTimeout(confetti, 400);
    window.history.replaceState(null, "", "/");
    return () => clearTimeout(t);
  }, []);
  return null;
}

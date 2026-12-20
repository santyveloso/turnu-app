"use client";

import { Loader2 } from "lucide-react";
import { useFormStatus } from "react-dom";

export function Submit({
  children,
  pending: label,
  className = "btn-primary",
  disabled = false,
}: {
  children: React.ReactNode;
  pending?: string;
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || disabled} className={className}>
      {pending && <Loader2 size={16} className="animate-spin" />}
      {pending ? (label ?? children) : children}
    </button>
  );
}

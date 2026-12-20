"use client";

import { CalendarDays, FolderOpen, Home, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PROGRESSO, SIMULADOS, TOOLS, TUTOR } from "./nav-items";
import styles from "./navigation.module.css";

const destinations = [
  { href: "/", label: "Hoje", icon: Home },
  { href: "/plano", label: "Plano", icon: CalendarDays },
  // No room in the phone tab bar: there it lives under "Mais" (TOOLS) and in the Hoje card.
  { ...PROGRESSO, compactHidden: true },
  SIMULADOS,
  { href: "/materiais", label: "Sebentas", icon: FolderOpen },
  TUTOR,
  { href: "/treino", label: "Ferramentas", compactLabel: "Mais", icon: LayoutGrid },
];

function under(path: string, href: string) {
  return path === href || (href !== "/" && path.startsWith(`${href}/`));
}

export function PrimaryNav({ compact = false }: { compact?: boolean }) {
  const path = usePathname();
  const current = destinations.find(({ href }) => under(path, href))
    ?? (TOOLS.some(({ href }) => under(path, href)) ? destinations.at(-1) : undefined);

  return (
    <nav aria-label="Navegação principal" className={compact ? styles.bottomNav : styles.sideNav}>
      {destinations.map((destination) => {
        if (compact && "compactHidden" in destination) return null;
        const { href, icon: Icon, label } = destination;
        return (
          <Link
            key={href}
            href={href}
            aria-current={current === destination ? (path === href ? "page" : "location") : undefined}
          >
            <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
            <span>{compact && "compactLabel" in destination ? destination.compactLabel : label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

import type { ReactNode } from "react";
import { Logo } from "@/components/ui";
import { AuthArtwork, type AuthVariant } from "./AuthArtwork";
import styles from "./auth-artwork.module.css";

export function AuthLayout({ children, variant = "signup" }: { children: ReactNode; variant?: AuthVariant }) {
  return (
    <main className={`mesh ${styles.canvas}`}>
      <Logo className={styles.mobileLogo} />
      <div className={styles.formArea}>
        <div className={styles.formSheet}>
          <div className={styles.formContent}>{children}</div>
        </div>
      </div>
      <AuthArtwork variant={variant} />
    </main>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { AuthLayout } from "../AuthLayout";
import { LoginForm } from "./LoginForm";
import styles from "../auth-artwork.module.css";

export default async function Conta(props: PageProps<"/entrar/conta">) {
  if (await currentUser()) redirect("/");
  const sp = await props.searchParams;
  const erro = typeof sp.erro === "string" ? sp.erro : null;
  return (
    <AuthLayout variant="login">
      <div className={styles.formStack}>
        <h1 className={styles.formTitle}>Bom regresso</h1>
        <p className={styles.formLead}>Indica o teu email e enviamos-te um link de entrada.</p>
        {erro && <p role="alert" className="rounded-2xl bg-bad-soft px-4 py-2.5 text-sm font-bold text-bad">{erro}</p>}
        <LoginForm />
      </div>
      <p className={styles.formFooter}>
        <Link href="/entrar" className="font-semibold text-brand underline-offset-4 hover:underline">
          Ainda não tenho conta
        </Link>
      </p>
    </AuthLayout>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthLayout } from "@/app/entrar/AuthLayout";
import { TERMS_VERSION } from "@/lib/legal";
import { requireUser } from "@/lib/session";
import { AcceptForm } from "./AcceptForm";

export const metadata: Metadata = { title: "Antes de continuar · Turnu" };

export default async function Aceitar() {
  const user = await requireUser();
  if (user.termsVersion === TERMS_VERSION) redirect("/");
  return (
    <AuthLayout variant="login">
      <AcceptForm name={user.name} updated={!!user.termsVersion} />
    </AuthLayout>
  );
}

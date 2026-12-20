import { Download } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { DEMO_USER_ID } from "@/lib/demo";
import { isAdmin, requireUser } from "@/lib/session";
import { DeleteAccount } from "./DeleteAccount";
import { EmailForm } from "./EmailForm";
import { ProfileForm } from "./ProfileForm";
import { ClickConsentSetting } from "@/components/ClickConsent";
import { TEST_PHASE } from "@/lib/testphase";

export default async function Perfil() {
  const user = await requireUser();
  return (
    <div className="max-w-3xl">
      <PageHeader title="O teu Turnu" sub="Como estudas comigo. Muda quando quiseres." />
      <section className="card mb-6 grid gap-3">
        <div className="text-lg font-black">Conta</div>
        {user.id === DEMO_USER_ID ? (
          <p className="text-sm font-semibold text-ink-2">Perfil de demo local. Podes voltar a entrar pelo botão de demo.</p>
        ) : user.email ? (
          <p className="text-sm font-semibold text-ink-2">
            Entras com <strong className="break-all text-ink">{user.email}</strong>: noutro computador pede um link em “Já tenho conta”.
          </p>
        ) : (
          <p className="text-sm font-semibold text-ink-2">Esta conta ainda não tem email. Sem ele, se saíres ou mudares de computador perdes o acesso ao teu progresso.</p>
        )}
        {user.id !== DEMO_USER_ID && <EmailForm current={user.email ?? ""} />}
        {isAdmin(user) && (
          <Link href="/admin" className="text-sm font-black text-brand hover:underline">
            Painel de administração →
          </Link>
        )}
      </section>
      <ProfileForm goal={user.goal >= 1 && user.goal <= 4 ? user.goal : 2} color={user.color} />
      <section className="card mt-6 grid gap-4" aria-labelledby="dados">
        <div>
          <h2 id="dados" className="text-lg font-black">Os teus dados</h2>
          <p className="mt-1 text-sm font-semibold text-ink-2">
            O que guardamos e porquê está na{" "}
            <Link href="/privacidade" className="font-bold text-brand hover:underline">política de privacidade</Link> e nos{" "}
            <Link href="/termos" className="font-bold text-brand hover:underline">termos</Link>.
          </p>
        </div>
        <a href="/api/conta/exportar" className="btn w-fit text-sm" download>
          <Download size={16} strokeWidth={2.2} aria-hidden="true" /> Exportar os meus dados
        </a>
        {TEST_PHASE && <ClickConsentSetting value={user.clickConsent} />}
        {user.id !== DEMO_USER_ID && <DeleteAccount />}
      </section>
    </div>
  );
}

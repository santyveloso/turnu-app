import { redirect } from "next/navigation";
import { listCourses } from "@/lib/courses";
import { canEnterDemo } from "@/lib/demo";
import { currentUser } from "@/lib/session";
import { AuthLayout } from "./AuthLayout";
import { Onboarding } from "./Onboarding";

export default async function Entrar(props: PageProps<"/entrar">) {
  if (await currentUser()) redirect("/");
  const sp = await props.searchParams;
  return (
    <AuthLayout>
      {sp.apagada === "1" && (
        <p role="status" className="mb-4 rounded-xl border-2 border-edge block-sage px-3.5 py-2.5 text-sm font-bold text-ink">
          A tua conta e todos os teus dados foram apagados.
        </p>
      )}
      <Onboarding courses={(await listCourses()).map(({ id, name, year }) => ({ id, name, year }))} email={typeof sp.email === "string" ? sp.email : ""} showDemo={await canEnterDemo()} />
    </AuthLayout>
  );
}

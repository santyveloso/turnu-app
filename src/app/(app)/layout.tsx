import { Flame, Target } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { leave } from "@/app/actions";
import { CourseSwitcher } from "@/components/CourseSwitcher";
import { Mascot } from "@/components/Mascot";
import { PrimaryNav } from "@/components/Nav";
import { Logo } from "@/components/ui";
import { activeCourse, listCourses } from "@/lib/courses";
import { DEMO_USER_ID } from "@/lib/demo";
import { profile } from "@/lib/game";
import { TERMS_VERSION } from "@/lib/legal";
import { goalSessions, sessionsToday } from "@/lib/loop";
import { requireUser } from "@/lib/session";
import { FeedbackButton } from "@/components/FeedbackButton";
import { TEST_PHASE } from "@/lib/testphase";
import { ClickConsent } from "@/components/ClickConsent";
import { ClickTracker } from "@/components/ClickTracker";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  if (user.termsVersion !== TERMS_VERSION) redirect("/aceitar");
  const [courses, course, p, today] = await Promise.all([listCourses(), activeCourse(), profile(user.id, user.goal), sessionsToday(user.id)]);
  const goal = goalSessions(user.goal);
  const switcher = <CourseSwitcher courses={courses} activeId={course?.id ?? null} />;

  return (
    <div className="md:flex">
      <a href="#conteudo" className="btn-primary fixed top-3 left-3 z-50 -translate-y-24 px-4 py-2 focus-visible:translate-y-0">Saltar para o conteúdo</a>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-5 overflow-y-auto p-4 pb-6 md:flex">
        <Link href="/" className="px-1.5 pt-1">
          <Logo />
        </Link>
        {switcher}
        <PrimaryNav />
        <div className="panel mt-auto p-3.5">
          <div className="flex items-center gap-3">
            <Mascot color={user.color} size={37} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-extrabold">{user.name}</div>
              <div className="truncate text-xs font-bold text-ink-3">Enfermagem · {user.year}.º ano</div>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] font-bold text-ink-2">
            <span>Meta de hoje</span>
            <span className="tabular-nums">{Math.min(today, goal)}/{goal} sessões</span>
          </div>
          <div className="mt-1.5 flex gap-1.5" aria-hidden="true">
            {Array.from({ length: goal }, (_, i) => (
              <div key={i} className={`h-2.5 flex-1 rounded-full border-2 border-edge ${i < today ? "bg-mint" : "bg-surface"}`} />
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] font-bold text-ink-3">
            <Link href="/perfil" className="hover:text-ink hover:underline">
              {user.email || user.id === DEMO_USER_ID ? "Perfil" : "Guarda o teu email"}
            </Link>
            <form action={leave}>
              <button className="hover:text-ink hover:underline">Sair</button>
            </form>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center gap-2.5 border-b-2 border-edge bg-bg/95 px-4 py-1.5 backdrop-blur-sm md:hidden">
          <Link href="/" aria-label="Início">
            <Mascot color={user.color} size={36} />
          </Link>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-ink-2 tabular-nums">
            <span className="sr-only">Dias consecutivos:</span>
            <Flame size={15} aria-hidden="true" />
            {p.streak}
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-ink-2 tabular-nums">
            <span className="sr-only">Sessões de hoje:</span>
            <Target size={15} aria-hidden="true" />
            {Math.min(today, goal)}/{goal}
          </span>
          <div className="ml-auto w-[52%] max-w-52">{switcher}</div>
        </header>
        <main id="conteudo" tabIndex={-1} className="mx-auto w-full outline-none max-w-[1240px] px-4 pt-4 pb-32 md:px-10 md:pt-10 md:pb-16">{children}</main>
      </div>

      <PrimaryNav compact />
      {TEST_PHASE && <FeedbackButton />}
      {TEST_PHASE && user.clickConsent === "yes" && <ClickTracker />}
      {TEST_PHASE && !user.clickConsent && <ClickConsent />}
    </div>
  );
}

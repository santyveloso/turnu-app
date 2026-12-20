import { ClickTracker } from "@/components/ClickTracker";
import { FeedbackButton } from "@/components/FeedbackButton";
import { currentUser } from "@/lib/session";
import { TEST_PHASE } from "@/lib/testphase";

export default async function SessaoLayout({ children }: { children: React.ReactNode }) {
  const user = TEST_PHASE ? await currentUser() : null;
  return (
    <>
      {children}
      {TEST_PHASE && <FeedbackButton placement="session" />}
      {user?.clickConsent === "yes" && <ClickTracker />}
    </>
  );
}

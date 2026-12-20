import { Calculator } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { CALC_KINDS, generateProblem } from "@/lib/calc";
import { requireUser } from "@/lib/session";
import { Drill } from "./Drill";

export default async function Calculos() {
  const user = await requireUser();
  return (
    <div>
      <PageHeader
        icon={Calculator}
        title="Cálculos"
        sub="Doses, diluições e perfusões. Vírgula ou ponto, tanto faz."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Drill first={generateProblem()} color={user.color} />
        <aside className="card h-fit lg:sticky lg:top-8">
          <div className="mb-3 text-lg font-black">Cábula</div>
          <ul className="grid gap-2.5">
            {CALC_KINDS.map((k) => (
              <li key={k.kind} className="border-t border-line py-2.5">
                <div className="text-sm font-black">{k.label}</div>
                <div className="text-sm text-ink-2">{k.hint}</div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs font-bold text-ink-3">Macrogotas = 20 gotas/ml · Microgotas = 60 gotas/ml · 1 mg = 1000 µg</p>
        </aside>
      </div>
    </div>
  );
}

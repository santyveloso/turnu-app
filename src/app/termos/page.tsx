import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { CONTACT_EMAIL, CONTROLLER } from "@/lib/legal";

export const metadata: Metadata = { title: "Termos de utilização · Turnu" };

export default function Termos() {
  return (
    <LegalPage title="Termos de utilização" updated="15 de dezembro de 2026">
      <p>
        O Turnu é um projeto de estudo ({CONTROLLER}), gratuito e em fase de testes. Ao criar conta aceitas estes termos e a política de
        privacidade.
      </p>

      <section>
        <h2>O que o Turnu é, e o que não é</h2>
        <ul>
          <li>Uma ferramenta para estudar a partir das tuas sebentas. Pode ter falhas, mudar ou ficar indisponível sem aviso durante os testes.</li>
          <li>Não substitui as aulas, os professores, as sebentas nem os protocolos e normas clínicas. A IA pode errar: confirma sempre nas fontes antes de aplicares alguma coisa na prática.</li>
        </ul>
      </section>

      <section>
        <h2>A tua conta</h2>
        <p>Uma conta por pessoa. Entras com um link enviado para o teu email, por isso és responsável pelo acesso a esse email.</p>
      </section>

      <section>
        <h2>O que carregas e escreves</h2>
        <ul>
          <li>És responsável pelo conteúdo que carregas e escreves, e só deves carregar material que tens o direito de usar para estudo.</li>
          <li>Não podes colocar dados identificáveis de doentes.</li>
          <li>Podemos remover conteúdo que viole estes termos.</li>
        </ul>
      </section>

      <section>
        <h2>Uso aceitável</h2>
        <p>Não tentes aceder a dados de outros alunos, sobrecarregar o serviço ou usá-lo para fins que não sejam o teu estudo.</p>
      </section>

      <section>
        <h2>Fim da utilização</h2>
        <p>Podes apagar a conta quando quiseres, no Perfil. Podemos terminar a versão de testes; nesse caso avisamos antes e podes exportar os teus dados.</p>
      </section>

      <section>
        <h2>Responsabilidade</h2>
        <p>
          O Turnu é fornecido tal como está, sem garantias de que as explicações estão completas ou certas. Na medida em que a lei o permite, não
          respondemos por decisões tomadas com base nele.
        </p>
      </section>

      <section>
        <h2>Alterações e lei aplicável</h2>
        <p>
          Se estes termos mudarem, pedimos-te que os aceites de novo. Aplica-se a lei portuguesa. Dúvidas: <strong className="rounded block-ochre px-1">{CONTACT_EMAIL}</strong>
        </p>
      </section>
    </LegalPage>
  );
}

import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { CONTACT_EMAIL, CONTROLLER } from "@/lib/legal";
import { TEST_PHASE } from "@/lib/testphase";

export const metadata: Metadata = { title: "Política de privacidade · Turnu" };

export default function Privacidade() {
  return (
    <LegalPage title="Política de privacidade" updated="15 de dezembro de 2026">
      <p>
        O Turnu é uma ferramenta de estudo para estudantes de Enfermagem. Esta política explica que dados guardamos, para quê, onde ficam e o que
        podes fazer com eles.
      </p>

      <section>
        <h2>Quem é responsável</h2>
        <p>
          {CONTROLLER}. Contacto: <strong className="rounded block-ochre px-1">{CONTACT_EMAIL}</strong>
        </p>
      </section>

      <section>
        <h2>Que dados guardamos</h2>
        <ul>
          <li>Conta: nome, email, ano do curso e preferências de estudo.</li>
          <li>O que carregas: as tuas sebentas (o ficheiro original e o texto extraído).</li>
          <li>O que escreves e fazes no estudo: perguntas ao Tutor e respostas, sessões, simulados, cartas, resumos, exames no plano e progresso.</li>
          <li>Registo de ações, sem conteúdo: por exemplo &ldquo;enviou uma pergunta com 120 caracteres&rdquo; ou &ldquo;terminou uma sessão com 7 em 10&rdquo;. Nunca guardamos aqui o que escreves, nomes de ficheiros nem emails.</li>
          <li>Erros técnicos do servidor, para os corrigirmos.</li>
          <li>O feedback que nos envias e, só se a escolheres, uma captura do ecrã.</li>
        </ul>
      </section>

      <section>
        <h2>Para que os usamos</h2>
        <p>
          Para a app funcionar (entrar, guardar o teu progresso, gerar explicações e perguntas a partir das tuas sebentas) e para a melhorar. A base
          legal é a execução do serviço que pediste ao criar conta. Não vendemos dados, não fazemos publicidade e nenhum outro aluno vê as tuas
          sebentas, conversas ou progresso.
        </p>
      </section>

      <section>
        <h2>Onde ficam e com quem são partilhados</h2>
        <ul>
          <li>Base de dados e ficheiros: Supabase, em Frankfurt (União Europeia).</li>
          <li>Servidor da app: Render, em Frankfurt (União Europeia).</li>
          <li>
            Inteligência artificial (OpenAI, quando estiver ativa): para gerar uma resposta enviamos só os excertos das sebentas que interessam e o
            texto da pergunta ou da resposta em causa. O teu nome e o teu email nunca vão para a IA. Este fornecedor pode tratar dados fora da UE; as
            garantias aplicáveis ficam confirmadas na revisão jurídica.
          </li>
          <li>Email: usamos o Gmail (Google) para te enviar o link de entrada.</li>
        </ul>
      </section>

      <section>
        <h2>Durante quanto tempo</h2>
        <p>
          Enquanto tiveres conta. O registo de ações e os erros técnicos são apagados ao fim de 90 dias. Se apagares a conta, apagamos de imediato
          os teus dados e ficheiros; as cópias de segurança automáticas dos fornecedores desaparecem no ciclo normal delas.
        </p>
      </section>

      {TEST_PHASE && (
        <section id="fase-de-testes" className="scroll-mt-6">
          <h2>Fase de testes</h2>
          <p>
            Enquanto o Turnu está em testes, há duas coisas a mais. Ambas acabam quando a fase de testes terminar.
          </p>
          <ul>
            <li>
              <strong>Registo de cliques, só se aceitares.</strong> Guardamos as páginas que abres, os botões e links em que carregas (pelo nome do
              botão ou pelo endereço da página, nunca pelo nome das tuas sebentas ou conversas), os cliques que não acertam em nada ou que se
              repetem, e quando entras e sais de uma caixa de texto e quanto tempo lá ficas. Nunca o que escreves. Serve só para ver onde a app
              confunde. Podes mudar a tua escolha no Perfil e é apagado ao fim de 90 dias, como o resto do registo de ações.
            </li>
            <li>
              <strong>Feedback.</strong> O botão &ldquo;?&rdquo; envia o teu texto, a página, o tamanho do ecrã, o navegador e as tuas ações dos 5
              minutos anteriores. A captura do ecrã só vai se a juntares, e vês antes o que vai. Fica guardado até ser tratado ou até apagares a
              conta.
            </li>
          </ul>
        </section>
      )}

      <section>
        <h2>Os teus direitos</h2>
        <ul>
          <li>Ver e exportar os teus dados: Perfil, &ldquo;Exportar os meus dados&rdquo; (ficheiro JSON).</li>
          <li>Corrigir: Perfil.</li>
          <li>Apagar tudo: Perfil, &ldquo;Apagar conta&rdquo;.</li>
          <li>Opor-te, limitar o tratamento ou pedir esclarecimentos: escreve para {CONTACT_EMAIL}.</li>
          <li>Reclamar junto da Comissão Nacional de Proteção de Dados (cnpd.pt).</li>
        </ul>
      </section>

      <section>
        <h2>Dados de doentes</h2>
        <p>
          Não carregues nem escrevas dados que identifiquem doentes (nomes, números de processo, datas de nascimento, moradas, fotografias ou
          casos reconhecíveis). O Turnu é para estudar matéria, não para registar casos clínicos reais.
        </p>
      </section>
    </LegalPage>
  );
}

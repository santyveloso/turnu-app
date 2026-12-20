/** Rules every generated multiple-choice question follows, so the right answer can't be guessed without the content. */
export const MCQ_RULES =
  "Escolha múltipla: as 4 opções têm comprimento e estrutura parecidos; a certa não pode ser a mais longa nem a mais matizada. " +
  "Nada de absolutos (sempre, nunca, qualquer, todos, única, apenas, automaticamente) só nas erradas: ou aparecem também na certa, ou em nenhuma. " +
  "Nenhuma opção repete palavras da pergunta que denunciem a certa. Os distratores são erros típicos de aluno sobre este conteúdo, não absurdos. " +
  "As opções são baralhadas depois: na explicação nunca te refiras a elas por letra ou posição. Ao aluno nunca digas 'excertos': diz 'a sebenta' ou o nome do documento.";

const ABSOLUTES = /(^|[^\p{L}])(sempre|nunca|qualquer|todos|todas|única|unico|único|apenas|automaticamente|exclusivamente|obrigatoriamente)(?=[^\p{L}]|$)/iu;

/** True when an MCQ gives its answer away: the right option is clearly the longest, or only the wrong ones use absolutes. */
export function mcqGivesAway(options: string[], correct: number) {
  const len = options.map((o) => o.trim().length);
  const longest = len.every((l, i) => i === correct || len[correct] > l * 1.3);
  const wrongAbs = options.filter((o, i) => i !== correct && ABSOLUTES.test(o)).length;
  return longest || (wrongAbs >= 2 && !ABSOLUTES.test(options[correct]));
}

/** Shuffles the options so the right answer's position is random, whatever the model did. */
export function shuffleOptions(options: string[], correct: number) {
  const order = options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { options: order.map((i) => options[i]), correct: order.indexOf(correct) };
}

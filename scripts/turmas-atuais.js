// Cada chamada recebe somente uma escola. Não confundir módulos simultâneos
// com uma sucessão de semestres, nem assumir que o número maior é o atual.
export function turmasAtuais(turmas, series = {}) {
  const grupos = new Map();
  const manter = new Set();
  for (const t of turmas) {
    if (!t.disc.some(d => d[2] || d[3])) continue;
    const nome = t.nome.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
    const m = t.mod === 'eja' && nome.match(/^(.*?)(MODULO|ETAPA)\s*(?:[IVXL]+|\d+)[ºª°]?\s*[-–— ]+(.+)$/);
    if (!m) { manter.add(t); continue; }
    const chave = m.slice(1).map(s => s.replace(/[^A-Z0-9]/g,'')).join('|');
    const serie = series[t.ids[0]];
    const fim = serie?.e.findLastIndex(v => v > 0) ?? -1;
    if (fim < 0) { manter.add(t); continue; }
    const grupo = grupos.get(chave);
    if (!grupo || fim > grupo.fim) grupos.set(chave, {fim, itens:[t]});
    else if (fim === grupo.fim) grupo.itens.push(t);
  }
  for (const g of grupos.values()) for (const t of g.itens) manter.add(t);
  const atuais = new Map();
  for (const t of turmas) {
    if (!manter.has(t)) continue;
    const anterior = atuais.get(t.nome);
    if (!anterior) atuais.set(t.nome,t);
    else {
      anterior.ids.push(...t.ids);
      anterior.disc.push(...t.disc);
      for (const k of ['total','conf','validas','agu']) anterior[k] = Math.round((anterior[k]+t[k])*100)/100;
    }
  }
  return [...atuais.values()];
}

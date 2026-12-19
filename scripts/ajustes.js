import fs from 'node:fs';
import path from 'node:path';
const normal = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
export function ajustar(raiz,unidades,ano,avisos) {
  const arquivo=path.join(raiz,'dados_corrigidos.txt');
  if(!fs.existsSync(arquivo))return;
  const blocos=fs.readFileSync(arquivo,'utf8').replace(/^\s*#.*$/gm,'').split(/^\s*\[CORRECAO\]\s*$/gmi);
  if(blocos.shift().trim())throw Error('dados_corrigidos.txt precisa começar com [CORRECAO]');
  const usados=new Set();
  for(const [i,bloco] of blocos.entries()){
    const rotulo='dados_corrigidos.txt, bloco '+(i+1);
    const erro=msg=>{throw Error(rotulo+' — '+msg)};
    const campos=new Map();
    for(const l of bloco.split(/\r?\n/).filter(s=>s.trim())){
      const p=l.indexOf(':');
      if(p<1)erro('Linha inválida: '+l);
      const k=normal(l.slice(0,p));
      if(campos.has(k))erro('Campo repetido: '+k);
      campos.set(k,l.slice(p+1).trim());
    }
    const get=k=>campos.get(k)||'';
    if(normal(get('SITUACAO'))==='INATIVA')continue;
    if(normal(get('SITUACAO'))!=='ATIVA')erro('Informe Ativa ou Inativa.');
    for(const k of ['ANO','ESCOLA','TURMA','DISCIPLINA'])if(!get(k))erro('Falta '+k);
    if(get('ANO')!==ano){avisos.push(rotulo+' ignorado por diferença de ano.');continue;}
    const alvos=[];
    for(const u of unidades)if(normal(u.nome)===normal(get('ESCOLA')))
      for(const t of u.turmas)if(normal(t.nome)===normal(get('TURMA')))
        for(const d of t.disc)if(normal(d[0])===normal(get('DISCIPLINA')))alvos.push([t,d]);
    if(alvos.length!==1){avisos.push(rotulo+' ignorado. Correspondências encontradas: '+alvos.length);continue;}
    const [[t,d]]=alvos;
    if(usados.has(d))erro('Já existe uma correção ativa para essa disciplina e turma.');
    usados.add(d);
    const ler=k=>{
      const v=get(k);
      if(!v)return null;
      if(!/^\d+([.,]\d{1,2})?$/.test(v)||Number(v.replace(',','.'))>100000)erro('Valor inválido em '+k);
      return Number(v.replace(',','.'));
    };
    const chaves=['PREVISTA','CONFIRMADAS','AGUARDANDO'];
    const novos=chaves.map(ler),originais=chaves.map(k=>ler('ORIGINAL'+k));
    if(novos.every(v=>v===null)||novos[0]===0)erro('Informe ajustes válidos.');
    if(novos.every((v,j)=>v===null||v===d[j+1]))continue;
    if(originais.some((v,j)=>v!==null&&v!==d[j+1])){
      avisos.push(rotulo+' ignorado. O Excel mudou. Revise os valores originais.');continue;
    }
    novos.forEach((v,j)=>{if(v!==null)d[j+1]=v});
    d[4]=Math.min(d[1],d[2]);
    (t.corrigidas??=[]).push(d[0]);
    for(const [j,k] of ['total','conf','agu','validas'].entries())t[k]=Number(t.disc.reduce((s,item)=>s+item[j+1],0).toFixed(2));
    console.log(rotulo+' aplicado em '+t.nome+' / '+d[0]);
  }
}

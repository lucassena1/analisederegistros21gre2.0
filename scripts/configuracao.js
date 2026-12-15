// Lê o arquivo configuracao.txt (na raiz do projeto): data de emissão e metas.
//
// O arquivo é editado à mão, inclusive pelo site do GitHub antes de publicar no
// Vercel. Por isso a leitura é tolerante: aceita "Chave: valor" ou "Chave valor",
// maiúsculas ou minúsculas, com ou sem acento, com "%" e com vírgula decimal.
// Um valor inválido não derruba o build: vira aviso e o painel usa o padrão.

import fs from 'node:fs';
import path from 'node:path';
import { decodificarTexto } from './leitor-planilhas.js';

export const ARQUIVO_CONFIGURACAO = 'configuracao.txt';
export const METAS_PADRAO = { regular: 93, eja: 85 };

// Nomes aceitos para cada campo (sem acento, minúsculas). O mais longo vence.
const CAMPOS = [
  ['data', ['emitido em', 'data de emissao', 'data dos dados', 'data']],
  ['regular', ['porcentagem regular', 'percentual regular', 'meta do ensino regular', 'meta regular', 'regular']],
  ['eja', ['porcentagem eja', 'percentual eja', 'meta modulo eja', 'meta da eja', 'meta eja', 'eja']]
];
const ROTULO = { data: 'Emitido em', regular: 'Porcentagem Regular', eja: 'Porcentagem EJA' };

const semAcento = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const escaparRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Descobre de qual campo é a linha e separa o valor. */
function identificar(linha) {
  // Em texto NFC, tirar o acento não muda o tamanho da linha: as posições batem.
  const base = semAcento(linha).toLowerCase();
  let melhor = null;
  for (const [campo, nomes] of CAMPOS) {
    for (const nome of nomes) {
      const m = new RegExp(`^${nome.split(' ').map(escaparRegex).join('\\s+')}(?=$|[\\s:=])`).exec(base);
      if (m && (!melhor || m[0].length > melhor.tamanho)) melhor = { campo, tamanho: m[0].length };
    }
  }
  if (!melhor) return null;
  // Aceita também "Meta EJA (%): 85", como no painel antigo.
  const valor = linha.slice(melhor.tamanho).replace(/^\s*(\(\s*%\s*\))?\s*[:=]?\s*/, '').replace(/\s+#.*$/, '').trim();
  return { campo: melhor.campo, valor };
}

/** "07/12/2026", "7/12/26", "07-12-2026" ou "07/12/2026 14:30" (hora opcional). */
function lerData(texto) {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:\s+(?:[àa]s\s+)?(\d{1,2})[:h](\d{2}))?$/i.exec(texto);
  if (!m) return null;
  const dia = Number(m[1]), mes = Number(m[2]);
  let ano = Number(m[3]);
  if (ano < 100) ano += 2000;
  // Meio-dia em Teresina, para o mês não mudar com o fuso horário.
  const data = new Date(Date.UTC(ano, mes - 1, dia, 15));
  if (data.getUTCFullYear() !== ano || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) return null;
  const z = n => String(n).padStart(2, '0');
  const hora = m[4] !== undefined ? ` às ${z(Number(m[4]))}:${m[5]}` : '';
  if (hora && (Number(m[4]) > 23 || Number(m[5]) > 59)) return null;
  return { texto: `${z(dia)}/${z(mes)}/${ano}${hora}`, data };
}

/** Porcentagem entre 1 e 100: "93", "93%", "92,5". */
function lerPorcentagem(texto) {
  const s = texto.replace(/%/g, '').replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = Number(s);
  return v > 0 && v <= 100 ? v : null;
}

const fmt = v => String(v).replace('.', ',');

/**
 * Retorna { encontrado, emitidoEm, dataReferencia, metas: { regular, eja }, avisos }.
 * emitidoEm é o texto mostrado no painel e nos relatórios (null se vazio).
 * dataReferencia é a data em si, usada para saber qual mês ainda está em andamento.
 */
export function lerConfiguracao(raiz) {
  const avisos = [];
  const cfg = { encontrado: false, emitidoEm: null, dataReferencia: null, metas: { ...METAS_PADRAO }, avisos };
  const arquivo = path.join(raiz, ARQUIVO_CONFIGURACAO);
  if (!fs.existsSync(arquivo)) {
    avisos.push(`O arquivo ${ARQUIVO_CONFIGURACAO} não foi encontrado na raiz do projeto. O painel usa a data da publicação e as metas padrão (regular ${METAS_PADRAO.regular}%, EJA ${METAS_PADRAO.eja}%).`);
    return cfg;
  }
  cfg.encontrado = true;
  const vistos = new Set();
  for (const bruta of decodificarTexto(fs.readFileSync(arquivo)).split(/\r?\n/)) {
    const linha = bruta.replace(/^﻿/, '').normalize('NFC').trim();
    if (!linha || linha.startsWith('#')) continue;
    const item = identificar(linha);
    if (!item) {
      avisos.push(`${ARQUIVO_CONFIGURACAO}: a linha "${linha.slice(0, 60)}" não foi reconhecida e ficou de fora. Use "Emitido em:", "Porcentagem Regular:" ou "Porcentagem EJA:".`);
      continue;
    }
    vistos.add(item.campo);
    if (item.campo === 'data') {
      if (!item.valor) continue;
      const d = lerData(item.valor);
      if (d) { cfg.emitidoEm = d.texto; cfg.dataReferencia = d.data; }
      else {
        cfg.emitidoEm = item.valor;
        avisos.push(`${ARQUIVO_CONFIGURACAO}: "Emitido em: ${item.valor}" não está no formato dia/mês/ano (ex.: 07/12/2026). O texto aparece como foi escrito.`);
      }
      continue;
    }
    const v = lerPorcentagem(item.valor);
    if (v === null) {
      avisos.push(`${ARQUIVO_CONFIGURACAO}: "${ROTULO[item.campo]}: ${item.valor}" não é uma porcentagem entre 1 e 100. O painel usa ${METAS_PADRAO[item.campo]}%.`);
      continue;
    }
    const inteira = Math.max(1, Math.round(v));
    if (inteira !== v) avisos.push(`${ARQUIVO_CONFIGURACAO}: ${ROTULO[item.campo]} ${fmt(v)}% foi arredondada para ${inteira}%.`);
    cfg.metas[item.campo] = inteira;
  }
  if (!cfg.emitidoEm) avisos.push(`${ARQUIVO_CONFIGURACAO}: "Emitido em" está vazio. O painel mostra a data da publicação.`);
  for (const campo of ['regular', 'eja']) {
    if (!vistos.has(campo)) avisos.push(`${ARQUIVO_CONFIGURACAO}: a linha "${ROTULO[campo]}" não foi encontrada. O painel usa ${METAS_PADRAO[campo]}%.`);
  }
  return cfg;
}

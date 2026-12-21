// Radar da Amazônia – lógica principal (estado + busca de município + visão Estado inteiro)
const CORES = { 1: '#2F6427', 2: '#7A5900', 3: '#9E4212', 4: '#9E2A1C' };
const CORES_ESCURO = { 1: '#74C46B', 2: '#E5B94C', 3: '#F09356', 4: '#F27A6E' };
const corDoNivel = (n) => (document.documentElement.dataset.tema === 'escuro' ? CORES_ESCURO : CORES)[n] || CORES[1];
const NOMES = { 1: 'Alerta verde', 2: 'Alerta amarelo', 3: 'Alerta laranja', 4: 'Alerta vermelho' };
const OPCAO_ESTADO_INTEIRO = 'Estado inteiro';

let indiceEstados = null;
let orient = null;
let estadoAtual = 'RO';
let municipioAtual = 'Porto Velho';
let modoEstadoInteiro = false;
let municipiosDoEstado = [];
let tentarNovamenteFn = null;
let atualizarDropdownEstadoFn = null;
let ultimoPainel = null;
let botaoAudioAtivo = null;
let timerAvisoBusca = null;
let periodoAtual = 8;
let modoGrafico = 'casos';
let metricaCidades = 'casos';
let camadaMapa = 'alerta';
const cacheEstados = {};
const niveisMapa = {};
const resumoMapa = {};
const ABAS_VALIDAS = ['painel', 'sintomas', 'prevencao', 'malaria', 'perguntas'];
const CHAVE_LOCAL = 'radar_local_v1';
const CHAVE_FONTE = 'radar_fonte_v1';
const CHAVE_TEMA = 'radar_tema_v1';

function salvarLocal(uf, municipio, estadoInteiro) {
  try {
    localStorage.setItem(CHAVE_LOCAL, JSON.stringify({ uf, municipio, estadoInteiro: Boolean(estadoInteiro) }));
  } catch (e) {}
}

function lerLocalSalvo() {
  try {
    const bruto = localStorage.getItem(CHAVE_LOCAL);
    return bruto ? JSON.parse(bruto) : null;
  } catch (e) {
    return null;
  }
}

function mostrarAvisoBusca(mensagem) {
  const el = $('aviso-busca');
  if (!el) return;
  el.textContent = mensagem;
  el.hidden = false;
  clearTimeout(timerAvisoBusca);
  timerAvisoBusca = setTimeout(() => { el.hidden = true; }, 6500);
}

function limparAvisoBusca() {
  const el = $('aviso-busca');
  if (!el) return;
  clearTimeout(timerAvisoBusca);
  el.hidden = true;
  el.textContent = '';
}

const $ = (id) => document.getElementById(id);
function preencherLista(el, itens) {
  el.textContent = '';
  const frag = document.createDocumentFragment();
  itens.forEach((texto) => {
    const li = document.createElement('li');
    li.textContent = texto;
    frag.appendChild(li);
  });
  el.appendChild(frag);
}
const ordenarPt = (a, b) => a.localeCompare(b, 'pt-BR');
const normalizar = (texto) =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

function anunciar(mensagem) {
  const el = $('status-leitor');
  if (el) el.textContent = mensagem;
}

function mostrarErro(mensagem, aoTentarDeNovo) {
  $('erro-texto').textContent = mensagem;
  $('erro-box').hidden = false;
  tentarNovamenteFn = aoTentarDeNovo;
}

function limparErro() {
  $('erro-box').hidden = true;
  $('erro-texto').textContent = '';
  tentarNovamenteFn = null;
}

function atualizarBotaoEstadoInteiro() {
  const btn = $('btn-estado-inteiro');
  if (!btn) return;
  btn.setAttribute('aria-pressed', modoEstadoInteiro ? 'true' : 'false');
  btn.textContent = modoEstadoInteiro ? 'Ver município' : 'Ver estado inteiro';
}

function encontrarOpcao(texto, permitirParcial) {
  const busca = normalizar(texto);
  if (!busca) return null;

  if (normalizar(OPCAO_ESTADO_INTEIRO) === busca) return OPCAO_ESTADO_INTEIRO;

  const exato = municipiosDoEstado.find((nome) => normalizar(nome) === busca);
  if (exato) return exato;
  if (!permitirParcial) return null;

  const opcoes = [OPCAO_ESTADO_INTEIRO, ...municipiosDoEstado];
  const porPrefixo = opcoes.filter((nome) => normalizar(nome).startsWith(busca));
  if (porPrefixo.length === 1) return porPrefixo[0];

  const porTrecho = opcoes.filter((nome) => normalizar(nome).includes(busca));
  if (porTrecho.length === 1) return porTrecho[0];

  return null;
}

function configurarEventos() {
  const selEstado = $('estado');
  const campoMuni = $('municipio');

  selEstado.addEventListener('change', () => carregarEstado(selEstado.value));

  const aplicarBusca = (permitirParcial) => {
    const encontrado = encontrarOpcao(campoMuni.value, permitirParcial);
    if (!encontrado) return false;
    limparAvisoBusca();
    campoMuni.value = encontrado;
    if (encontrado === OPCAO_ESTADO_INTEIRO) {
      mostrarEstadoInteiro(estadoAtual);
    } else {
      mostrar(estadoAtual, encontrado);
    }
    return true;
  };

  const avisarNaoEncontrado = (digitado) => {
    const atual = modoEstadoInteiro ? OPCAO_ESTADO_INTEIRO : municipioAtual;
    const msg = 'Município "' + digitado + '" ainda não está no painel deste estado. Mostrando ' + atual + ' — você também pode escolher "Estado inteiro".';
    mostrarAvisoBusca(msg);
    anunciar(msg);
  };

  campoMuni.addEventListener('input', () => {
    limparAvisoBusca();
    aplicarBusca(false);
  });
  campoMuni.addEventListener('change', () => aplicarBusca(true));
  campoMuni.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const digitado = campoMuni.value.trim();
      if (!aplicarBusca(true) && digitado) {
        avisarNaoEncontrado(digitado);
      }
    }
  });
  campoMuni.addEventListener('blur', () => {
    const digitado = campoMuni.value.trim();
    if (!encontrarOpcao(digitado, false)) {
      if (digitado) avisarNaoEncontrado(digitado);
      campoMuni.value = modoEstadoInteiro ? OPCAO_ESTADO_INTEIRO : municipioAtual;
    }
  });

  $('btn-estado-inteiro').addEventListener('click', () => {
    if (modoEstadoInteiro) {
      campoMuni.value = municipioAtual;
      mostrar(estadoAtual, municipioAtual);
    } else {
      campoMuni.value = OPCAO_ESTADO_INTEIRO;
      mostrarEstadoInteiro(estadoAtual);
    }
  });

  $('btn-tentar').addEventListener('click', () => {
    if (typeof tentarNovamenteFn === 'function') tentarNovamenteFn();
  });

  document.querySelectorAll('[data-periodo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const novo = Number(btn.dataset.periodo);
      if (!novo || novo === periodoAtual) return;
      periodoAtual = novo;
      document.querySelectorAll('[data-periodo]').forEach((b) => {
        b.setAttribute('aria-pressed', Number(b.dataset.periodo) === periodoAtual ? 'true' : 'false');
      });
      reexibirPainelAtual();
    });
  });

  document.querySelectorAll('[data-modo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const novo = btn.dataset.modo;
      if (!novo || novo === modoGrafico || btn.disabled) return;
      modoGrafico = novo;
      atualizarBotoesModo();
      reexibirPainelAtual();
    });
  });

  document.querySelectorAll('[data-metrica]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const novo = btn.dataset.metrica;
      if (!novo || novo === metricaCidades) return;
      metricaCidades = novo;
      document.querySelectorAll('[data-metrica]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.metrica === metricaCidades ? 'true' : 'false');
      });
      renderizarComparacaoEstado(estadoAtual);
    });
  });
}

function atualizarBotoesModo() {
  document.querySelectorAll('[data-modo]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.modo === modoGrafico ? 'true' : 'false');
  });
}

function reexibirPainelAtual() {
  if (modoEstadoInteiro) mostrarEstadoInteiro(estadoAtual);
  else mostrar(estadoAtual, municipioAtual);
}

async function carregar() {
  limparErro();
  limparAvisoBusca();
  try {
    const [e, o] = await Promise.all([
      fetch('data/estados.json'),
      fetch('data/orientacoes.json'),
    ]);
    if (!e.ok || !o.ok) throw new Error('Falha ao carregar arquivos iniciais');
    indiceEstados = await e.json();
    orient = await o.json();
  } catch (err) {
    $('mini-resumo').textContent = 'Não foi possível carregar os dados iniciais.';
    mostrarErro(
      'Não foi possível carregar a lista de estados. Verifique sua conexão e tente de novo.',
      () => carregar()
    );
    return;
  }

  const selEstado = $('estado');
  selEstado.textContent = '';
  const estados = [...indiceEstados.estados].sort((a, b) => ordenarPt(a.nome, b.nome));

  estados.forEach((est) => {
    selEstado.add(new Option(est.nome + ' (' + est.sigla + ')', est.sigla));
  });

  const salvo = lerLocalSalvo();
  const ufSalvaValida = salvo && estados.some((est) => est.sigla === salvo.uf) ? salvo.uf : null;
  const inicial = ufSalvaValida || (estados.some((est) => est.sigla === 'RO') ? 'RO' : estados[0].sigla);
  if (ufSalvaValida && salvo.estadoInteiro) modoEstadoInteiro = true;

  selEstado.value = inicial;
  montarDropdownEstado(selEstado, estados);

  const muniPreferido = ufSalvaValida
    ? (salvo.estadoInteiro ? null : salvo.municipio)
    : (inicial === 'RO' ? 'Porto Velho' : null);

  await carregarEstado(inicial, muniPreferido);
  carregarMapaEstados();
}

function montarDropdownEstado(selEstado, estados) {
  const existente = selEstado.parentElement.querySelector('.estado-wrap');
  if (existente) existente.remove();

  selEstado.classList.add('sr');
  selEstado.tabIndex = -1;
  selEstado.setAttribute('aria-hidden', 'true');

  const wrap = document.createElement('div');
  wrap.className = 'estado-wrap';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'estado-btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-label', 'Selecionar estado');

  const menu = document.createElement('ul');
  menu.className = 'estado-menu';
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-label', 'Estados da Amazônia Legal');
  menu.hidden = true;

  const atualizarRotulo = () => {
    const atual = estados.find((e) => e.sigla === selEstado.value) || estados[0];
    btn.textContent = atual ? atual.nome + ' (' + atual.sigla + ')' : 'Estado';
    menu.querySelectorAll('.estado-op').forEach((op) => {
      op.setAttribute('aria-selected', op.dataset.uf === selEstado.value ? 'true' : 'false');
    });
  };

  const abrir = () => {
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    const selecionado = menu.querySelector('[aria-selected="true"]') || menu.querySelector('.estado-op');
    if (selecionado) selecionado.focus();
  };

  const fechar = (devolverFoco) => {
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (devolverFoco) btn.focus();
  };

  estados.forEach((est) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'presentation');
    const op = document.createElement('button');
    op.type = 'button';
    op.className = 'estado-op';
    op.setAttribute('role', 'option');
    op.dataset.uf = est.sigla;
    op.textContent = est.nome + ' (' + est.sigla + ')';
    op.addEventListener('click', () => {
      selEstado.value = est.sigla;
      atualizarRotulo();
      fechar(true);
      carregarEstado(est.sigla);
    });
    li.appendChild(op);
    menu.appendChild(li);
  });

  btn.addEventListener('click', () => (menu.hidden ? abrir() : fechar(false)));
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      abrir();
    }
  });

  menu.addEventListener('keydown', (e) => {
    const ops = [...menu.querySelectorAll('.estado-op')];
    const idx = ops.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      fechar(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      ops[(idx + 1) % ops.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      ops[(idx - 1 + ops.length) % ops.length].focus();
    } else if (e.key === 'Tab') {
      fechar(false);
    }
  });

  document.addEventListener('click', (e) => {
    if (!menu.hidden && !wrap.contains(e.target)) fechar(false);
  });

  atualizarRotulo();
  atualizarDropdownEstadoFn = atualizarRotulo;
  wrap.append(btn, menu);
  selEstado.insertAdjacentElement('afterend', wrap);
}

async function carregarEstado(uf, municipioPreferido) {
  const selEstado = $('estado');
  const campoMuni = $('municipio');
  const datalist = $('lista-municipios');
  const painel = $('painel-secao') || $('aba-painel');
  const infoEstado = indiceEstados.estados.find((est) => est.sigla === uf);
  const nomeEstado = infoEstado ? infoEstado.nome : uf;

  limparErro();
  limparAvisoBusca();

  if (!cacheEstados[uf]) {
    campoMuni.disabled = true;
    painel.setAttribute('aria-busy', 'true');
    $('mini-resumo').textContent = 'Carregando dados de ' + nomeEstado + '…';
    anunciar('Carregando municípios de ' + nomeEstado);

    try {
      const resp = await fetch('data/estados/' + uf + '.json');
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      cacheEstados[uf] = await resp.json();
    } catch (err) {
      campoMuni.disabled = false;
      painel.removeAttribute('aria-busy');
      $('mini-resumo').textContent = 'Não foi possível carregar ' + nomeEstado + '.';
      mostrarErro(
        'Não foi possível carregar os dados de ' + nomeEstado + '. Verifique sua internet e tente de novo.',
        () => carregarEstado(uf, municipioPreferido)
      );
      return;
    }

    campoMuni.disabled = false;
    painel.removeAttribute('aria-busy');
  }

  // Se o usuário trocou para outro estado enquanto este ainda baixava, ignora o antigo
  if (selEstado.value !== uf) return;

  estadoAtual = uf;
  const dadosEstado = cacheEstados[uf];
  if (typeof atualizarDropdownEstadoFn === 'function') atualizarDropdownEstadoFn();
  aplicarEstadoNoMapa(uf, dadosEstado);
  atualizarDestaqueMapa(uf);
  $('atualizado').textContent = 'Dados atualizados em ' + dadosEstado.atualizado + '.';
  $('fonte-aviso').textContent = dadosEstado.fonte !== 'infodengue'
    ? 'Atenção: os números desta versão são dados de exemplo, apenas para demonstração.'
    : '';

  municipiosDoEstado = Object.keys(dadosEstado.municipios || {}).sort(ordenarPt);
  datalist.textContent = '';
  [OPCAO_ESTADO_INTEIRO, ...municipiosDoEstado].forEach((nome) => {
    const opt = document.createElement('option');
    opt.value = nome;
    datalist.appendChild(opt);
  });

  const padrao =
    (municipioPreferido && municipiosDoEstado.includes(municipioPreferido) && municipioPreferido) ||
    (infoEstado && infoEstado.capital && municipiosDoEstado.includes(infoEstado.capital) && infoEstado.capital) ||
    municipiosDoEstado[0];

  if (padrao) municipioAtual = padrao;

  if (modoEstadoInteiro && !municipioPreferido) {
    campoMuni.value = OPCAO_ESTADO_INTEIRO;
    mostrarEstadoInteiro(uf);
  } else if (padrao) {
    campoMuni.value = padrao;
    mostrar(uf, padrao);
    anunciar(municipiosDoEstado.length + ' municípios disponíveis em ' + nomeEstado + '. Exibindo ' + padrao + '.');
  }
}

function chaveSemana(se) {
  const m = String(se).match(/(\d+)\/(\d+)/);
  return m ? Number(m[2]) * 100 + Number(m[1]) : 0;
}

function mediaValida(arr) {
  const vals = (arr || []).filter((x) => typeof x === 'number' && Number.isFinite(x));
  return vals.length ? vals.reduce((s, x) => s + x, 0) / vals.length : null;
}

function ultimoValido(arr) {
  if (!Array.isArray(arr)) return null;
  for (let i = arr.length - 1; i >= 0; i--) {
    if (typeof arr[i] === 'number' && Number.isFinite(arr[i])) return arr[i];
  }
  return null;
}

// Soma os casos reais de todos os municípios disponíveis do estado por semana.
function somarEstado(dadosEstado) {
  const nomes = Object.keys(dadosEstado.municipios || {}).sort(ordenarPt);
  const somaPorSemana = {};
  const nivelPorSemana = {};
  const tempAcum = {};
  const umidAcum = {};
  const rtAcum = {};
  let maiorNivel = 1;
  let populacaoTotal = 0;

  nomes.forEach((nome) => {
    const m = dadosEstado.municipios[nome];
    if (typeof m.populacao === 'number' && m.populacao > 0) populacaoTotal += m.populacao;
    m.semanas.forEach((se, i) => {
      somaPorSemana[se] = (somaPorSemana[se] || 0) + (Number(m.casos[i]) || 0);
      const nv = (m.nivel && m.nivel[i]) || 1;
      nivelPorSemana[se] = Math.max(nivelPorSemana[se] || 1, nv);
      if (Array.isArray(m.temp) && typeof m.temp[i] === 'number') {
        (tempAcum[se] = tempAcum[se] || []).push(m.temp[i]);
      }
      if (Array.isArray(m.umid) && typeof m.umid[i] === 'number') {
        (umidAcum[se] = umidAcum[se] || []).push(m.umid[i]);
      }
      if (Array.isArray(m.rt) && typeof m.rt[i] === 'number') {
        (rtAcum[se] = rtAcum[se] || []).push(m.rt[i]);
      }
    });
    const ultimoNivel = m.nivel[m.nivel.length - 1] || 1;
    if (ultimoNivel > maiorNivel) maiorNivel = ultimoNivel;
  });

  const semanas = Object.keys(somaPorSemana).sort((a, b) => chaveSemana(a) - chaveSemana(b));
  const casos = semanas.map((se) => somaPorSemana[se]);
  const niveis = semanas.map((se) => nivelPorSemana[se] || 1);
  const temp = semanas.map((se) => {
    const med = mediaValida(tempAcum[se]);
    return med === null ? null : Number(med.toFixed(1));
  });
  const umid = semanas.map((se) => {
    const med = mediaValida(umidAcum[se]);
    return med === null ? null : Number(med.toFixed(1));
  });
  const rt = semanas.map((se) => {
    const med = mediaValida(rtAcum[se]);
    return med === null ? null : Number(med.toFixed(2));
  });
  const incidencia = semanas.map((se, i) =>
    populacaoTotal > 0 ? Number(((casos[i] / populacaoTotal) * 100000).toFixed(1)) : null
  );

  return { semanas, casos, niveis, temp, umid, rt, incidencia, populacao: populacaoTotal, maiorNivel, nomes };
}

// Compara as últimas 3 semanas com as 3 anteriores. Retorna variação em % (ou null).
function variacao(casos) {
  if (casos.length < 6) return null;
  const soma = (a) => a.reduce((s, x) => s + x, 0);
  const rec = soma(casos.slice(-3)), ant = soma(casos.slice(-6, -3));
  return ant === 0 ? null : Math.round(((rec - ant) / ant) * 100);
}

function frase(v) {
  if (v === null) return 'Poucos casos registrados nas últimas semanas.';
  if (v > 15) return 'Os casos estão subindo';
  if (v < -15) return 'Os casos estão caindo';
  return 'Os casos estão estáveis';
}

function renderizarPainel({ rotuloMini, titulo, subtitulo, nivel, rotuloNivel, semanas, casos, niveis, temp, umid, rt, incidencia, avisoEscopo }) {
  const cor = corDoNivel(nivel);
  const v = variacao(casos);
  document.documentElement.style.setProperty('--cor-nivel', cor);

  $('mini-muni').textContent = rotuloMini;
  $('mini-resumo').textContent = frase(v);
  $('mini-nivel').textContent = rotuloNivel;
  $('mini-nivel').dataset.nivel = String(nivel);
  $('p-titulo').textContent = titulo;
  $('p-sub').textContent = subtitulo;
  $('p-nivel').textContent = rotuloNivel;
  $('p-nivel').dataset.nivel = String(nivel);

  const elAviso = $('aviso-escopo');
  if (avisoEscopo) {
    elAviso.textContent = avisoEscopo;
    elAviso.hidden = false;
  } else {
    elAviso.textContent = '';
    elAviso.hidden = true;
  }

  const qtd = Math.min(periodoAtual, semanas.length);
  const semRec = semanas.slice(-qtd);
  const casRec = casos.slice(-qtd);
  const nivRec = (niveis && niveis.length ? niveis : semanas.map(() => nivel)).slice(-qtd);
  const tempRec = Array.isArray(temp) ? temp.slice(-qtd) : [];
  const umidRec = Array.isArray(umid) ? umid.slice(-qtd) : [];
  const rtRec = Array.isArray(rt) ? rt.slice(-qtd) : [];
  const incRec = Array.isArray(incidencia) ? incidencia.slice(-qtd) : [];

  const temClima = tempRec.some((x) => typeof x === 'number' && Number.isFinite(x));
  const temRt = rtRec.some((x) => typeof x === 'number' && Number.isFinite(x));
  const btnClima = document.querySelector('[data-modo="clima"]');
  const btnRt = document.querySelector('[data-modo="rt"]');
  if (btnClima) btnClima.disabled = !temClima;
  if (btnRt) btnRt.disabled = !temRt;
  if ((modoGrafico === 'clima' && !temClima) || (modoGrafico === 'rt' && !temRt)) {
    modoGrafico = 'casos';
  }
  atualizarBotoesModo();

  const ultCasos = casRec.length ? casRec[casRec.length - 1] : 0;
  const totalPeriodo = casRec.reduce((s, x) => s + x, 0);
  const mediaPeriodo = casRec.length ? (totalPeriodo / casRec.length) : 0;

  const elTituloGraf = $('grafico-titulo');
  const elLinha = $('stat-resumo-linha');
  const elVar = $('stat-var');
  const elNota = $('grafico-nota');
  const elLegenda = $('grafico-legenda');
  if (elLegenda) elLegenda.hidden = modoGrafico !== 'casos';

  if (modoGrafico === 'clima') {
    const medT = mediaValida(tempRec);
    const medU = mediaValida(umidRec);
    if (elTituloGraf) elTituloGraf.textContent = 'Clima × Casos por semana';
    if (elLinha) {
      elLinha.textContent =
        'Temp. média: ' + (medT !== null ? medT.toFixed(1).replace('.', ',') + ' °C' : '—') +
        (medU !== null ? ' · Umidade média: ' + Math.round(medU) + '%' : '');
    }
    if (elVar) {
      elVar.textContent = medT !== null && medT >= 26 ? 'Clima favorável ao Aedes' : 'Clima moderado';
    }
    if (elNota) {
      elNota.textContent = 'Barras mostram os casos; linha laranja mostra a temperatura média semanal (InfoDengue). Calor acima de 26 °C acelera o ciclo do mosquito.';
      elNota.hidden = false;
    }
  } else if (modoGrafico === 'rt') {
    const rtUlt = ultimoValido(rtRec);
    if (elTituloGraf) elTituloGraf.textContent = 'Ritmo de transmissão (Rt)';
    if (elLinha) {
      elLinha.textContent = rtUlt !== null
        ? 'Rt mais recente: ' + rtUlt.toFixed(2).replace('.', ',') + ' · Limiar de aceleração: 1,00'
        : 'Dados de ritmo (Rt) indisponíveis.';
    }
    if (elVar) {
      elVar.textContent = rtUlt === null ? '' : (rtUlt >= 1 ? 'Acima de 1,0 (atenção)' : 'Abaixo de 1,0 (recuando)');
    }
    if (elNota) {
      elNota.textContent = 'Quando o Rt fica acima de 1,0, os casos tendem a crescer; abaixo de 1,0, a transmissão está desacelerando.';
      elNota.hidden = false;
    }
  } else {
    if (elTituloGraf) elTituloGraf.textContent = 'Casos por semana';
    if (elLinha) {
      elLinha.textContent =
        ultCasos + (ultCasos === 1 ? ' caso' : ' casos') + ' na última sem. · Média (' + casRec.length + ' sem.): ' +
        mediaPeriodo.toFixed(1).replace('.', ',') + ' · Total: ' + totalPeriodo;
    }
    if (elVar) {
      if (v === null) elVar.textContent = 'Poucos casos recentes';
      else if (v > 0) elVar.textContent = '↑ +' + v + '% (3 sem.)';
      else if (v < 0) elVar.textContent = '↓ ' + Math.abs(v) + '% (3 sem.)';
      else elVar.textContent = 'Estável (3 sem.)';
      elVar.title = 'Comparação das últimas 3 semanas com as 3 semanas anteriores';
    }
    if (elNota) {
      elNota.textContent = 'A barra com contorno escuro marca a semana mais recente; passe o mouse ou toque para ver detalhes.';
      elNota.hidden = false;
    }
  }

  desenharGrafico({
    semanas: semRec,
    casos: casRec,
    niveis: nivRec,
    temp: tempRec,
    umid: umidRec,
    rt: rtRec,
    incidencia: incRec,
    cor,
    modo: modoGrafico,
  });
  renderizarComparacaoEstado(estadoAtual);

  // Descrição textual acessível do gráfico para leitores de tela
  const descEl = $('grafico-desc');
  const canvasEl = $('grafico');
  if (descEl && canvasEl) {
    const tendenciaTxt = v === null ? 'sem tendência definida' : (v > 0 ? '+' : '') + v + '% (' + frase(v).toLowerCase() + ')';
    const serieTxt = semRec.map((s, i) => s + ': ' + casRec[i] + ' casos').join('; ');
    const resumoGrafico =
      'Gráfico (' + modoGrafico + ') de dengue em ' + rotuloMini + '. ' +
      rotuloNivel + '. Tendência: ' + tendenciaTxt + '. ' +
      'Valores das últimas ' + semRec.length + ' semanas: ' + serieTxt + '.';
    descEl.textContent = resumoGrafico;
    canvasEl.setAttribute('aria-label', 'Gráfico de dengue em ' + rotuloMini + ', ' + rotuloNivel);
  }
  const o = orient.niveis[nivel];
  $('o-texto').textContent = o.texto;
  preencherLista($('o-acoes'), o.acoes.slice(0, 3));
  preencherLista($('o-sinais'), orient.sinais_de_alarme.slice(0, 4));
  atualizarBotaoEstadoInteiro();

  ultimoPainel = {
    rotulo: rotuloMini,
    nivel,
    rotuloNivel,
    variacao: v,
    frase: frase(v),
    casosUltima: casRec.length ? casRec[casRec.length - 1] : 0,
    semanaUltima: semRec.length ? semRec[semRec.length - 1] : '',
    acoes: o.acoes.slice(0, 3),
    atualizado: ($('atualizado').textContent || '').trim(),
  };
  atualizarLinksUBS();
  pararAudio();
}

function renderizarComparacaoEstado(uf) {
  const cont = $('lista-cidades');
  const titulo = $('cidades-titulo');
  const nota = $('cidades-nota');
  const dadosEstado = cacheEstados[uf];
  if (!cont || !dadosEstado) return;

  const nomeEstado = dadosEstado.nome || uf;
  if (titulo) titulo.textContent = 'Cidades em ' + nomeEstado;

  const escuro = document.documentElement.dataset.tema === 'escuro';
  const barraNeutra = escuro ? '#314030' : '#DCE3D2';

  const lista = Object.entries(dadosEstado.municipios || {}).map(([nome, m]) => {
    const casRec = (m.casos || []).slice(-periodoAtual);
    const ult = m.casos.length ? (Number(m.casos[m.casos.length - 1]) || 0) : 0;
    const totalPer = casRec.reduce((s, x) => s + (Number(x) || 0), 0);
    let incPer = null;
    if (typeof m.populacao === 'number' && m.populacao > 0) {
      incPer = (totalPer / m.populacao) * 100000;
    } else if (Array.isArray(m.incidencia)) {
      const vals = m.incidencia.slice(-periodoAtual).filter((x) => typeof x === 'number' && Number.isFinite(x));
      if (vals.length) incPer = vals.reduce((s, x) => s + x, 0);
    }
    return {
      nome,
      ult,
      incPer: incPer !== null ? Number(incPer.toFixed(1)) : null,
      nv: m.nivel.length ? (m.nivel[m.nivel.length - 1] || 1) : 1,
    };
  });

  const usarIncidencia = metricaCidades === 'incidencia' && lista.some((x) => x.incPer !== null);
  lista.sort((a, b) => {
    const va = usarIncidencia ? (a.incPer || 0) : a.ult;
    const vb = usarIncidencia ? (b.incPer || 0) : b.ult;
    return (vb - va) || ordenarPt(a.nome, b.nome);
  });

  const maxVal = Math.max(...lista.map((x) => (usarIncidencia ? (x.incPer || 0) : x.ult)), 1);
  cont.textContent = '';

  const LIMITE = 6;
  const exibidos = lista.slice(0, LIMITE);
  if (!modoEstadoInteiro && municipioAtual && !exibidos.some((x) => x.nome === municipioAtual)) {
    const atualItem = lista.find((x) => x.nome === municipioAtual);
    if (atualItem) exibidos.push(atualItem);
  }

  exibidos.forEach((item) => {
    const ativa = !modoEstadoInteiro && item.nome === municipioAtual;
    const corItem = corDoNivel(item.nv);
    const valor = usarIncidencia ? (item.incPer || 0) : item.ult;
    const pct = valor === 0 ? 4 : Math.max(8, Math.round((valor / maxVal) * 100));

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cid-row' + (ativa ? ' ativa' : '');
    btn.setAttribute('aria-pressed', ativa ? 'true' : 'false');

    const cab = document.createElement('div');
    cab.className = 'cid-cab';
    const spNome = document.createElement('span');
    spNome.className = 'cid-nome';
    spNome.textContent = item.nome;
    const spVal = document.createElement('span');
    spVal.className = 'cid-val';
    spVal.style.color = corItem;
    spVal.textContent = usarIncidencia
      ? valor.toFixed(0) + ' / 100k'
      : item.ult + (item.ult === 1 ? ' caso' : ' casos');
    cab.append(spNome, spVal);

    const trilha = document.createElement('div');
    trilha.className = 'cid-trilha';
    const fill = document.createElement('div');
    fill.className = 'cid-fill';
    fill.style.width = pct + '%';
    fill.style.background = ativa ? corItem : barraNeutra;
    trilha.appendChild(fill);

    btn.append(cab, trilha);
    btn.addEventListener('click', () => {
      const campoMuni = $('municipio');
      if (campoMuni) campoMuni.value = item.nome;
      limparAvisoBusca();
      mostrar(uf, item.nome);
    });
    cont.appendChild(btn);
  });

  if (nota) {
    if (lista.length <= 1) {
      nota.textContent = 'No momento, apenas ' + (lista[0] ? lista[0].nome : 'esta cidade') + ' está incluída para ' + nomeEstado + '.';
    } else if (lista.length > LIMITE) {
      nota.textContent = usarIncidencia
        ? 'Top ' + LIMITE + ' de ' + lista.length + ' municípios por 100 mil hab. (' + periodoAtual + ' sem.). Use a busca no topo para qualquer cidade.'
        : 'Top ' + LIMITE + ' de ' + lista.length + ' municípios na última semana. Use a busca no topo para qualquer cidade.';
    } else if (usarIncidencia) {
      nota.textContent = 'Taxa acumulada em ' + periodoAtual + ' sem. por 100 mil hab. (IBGE). Clique em uma cidade para abrir.';
    } else {
      nota.textContent = 'Casos da última semana. Clique em uma cidade para ver o painel dela.';
    }
    nota.hidden = false;
  }
}

function mostrar(uf, nome) {
  const dadosEstado = cacheEstados[uf];
  if (!dadosEstado || !dadosEstado.municipios[nome]) return;
  modoEstadoInteiro = false;
  municipioAtual = nome;

  const m = dadosEstado.municipios[nome];
  const rotulo = nome + ' (' + uf + ')';
  const nivel = m.nivel[m.nivel.length - 1] || 1;
  salvarLocal(uf, nome, false);

  renderizarPainel({
    rotuloMini: rotulo,
    titulo: 'Painel: ' + rotulo,
    subtitulo: 'Situação em ' + rotulo,
    nivel,
    rotuloNivel: NOMES[nivel],
    semanas: m.semanas,
    casos: m.casos,
    niveis: m.nivel,
    temp: m.temp,
    umid: m.umid,
    rt: m.rt,
    incidencia: m.incidencia,
    avisoEscopo: '',
  });
}

function mostrarEstadoInteiro(uf) {
  const dadosEstado = cacheEstados[uf];
  if (!dadosEstado) return;
  modoEstadoInteiro = true;

  const { semanas, casos, niveis, temp, umid, rt, incidencia, maiorNivel, nomes } = somarEstado(dadosEstado);
  const nomeEstado = dadosEstado.nome || uf;
  const qtd = nomes.length;
  const plural = qtd === 1 ? '1 município incluído' : qtd + ' municípios incluídos';
  salvarLocal(uf, municipioAtual, true);

  renderizarPainel({
    rotuloMini: nomeEstado + ' (' + uf + ') – soma parcial',
    titulo: 'Painel: ' + nomeEstado + ' (' + uf + ') – Estado inteiro',
    subtitulo: 'Soma de ' + plural + ' no painel',
    nivel: maiorNivel,
    rotuloNivel: 'Maior alerta: ' + NOMES[maiorNivel],
    semanas,
    casos,
    niveis,
    temp,
    umid,
    rt,
    incidencia,
    avisoEscopo: qtd > 8
      ? 'Soma de todos os ' + qtd + ' municípios de ' + nomeEstado + ' com dados disponíveis no InfoDengue.'
      : 'Atenção: esta soma considera ' +
        (qtd === 1 ? 'o município incluído' : 'os ' + qtd + ' municípios incluídos') +
        ' no painel (' + nomes.join(', ') + ').',
  });
  anunciar('Exibindo visão Estado inteiro de ' + nomeEstado + ', somando ' + plural + ' no painel.');
}

// ==================== MAPA INTERATIVO DA AMAZÔNIA LEGAL ====================
function maiorNivelEstado(dadosEstado) {
  const munis = Object.values((dadosEstado && dadosEstado.municipios) || {});
  let maior = 1;
  munis.forEach((m) => {
    const ult = m.nivel && m.nivel.length ? m.nivel[m.nivel.length - 1] : 1;
    if (ult > maior) maior = ult;
  });
  return maior;
}

function nomeDoEstado(uf) {
  if (indiceEstados && indiceEstados.estados) {
    const info = indiceEstados.estados.find((e) => e.sigla === uf);
    if (info) return info.nome;
  }
  return uf;
}

function calcularResumoMapa(dadosEstado) {
  const soma = somarEstado(dadosEstado);
  const v = variacao(soma.casos);
  const tendencia = v === null ? 'estavel' : (v > 15 ? 'subindo' : (v < -15 ? 'caindo' : 'estavel'));
  const tempRec = mediaValida(soma.temp.slice(-4));
  const faixaClima = tempRec === null ? 0 : (tempRec >= 28.5 ? 3 : (tempRec >= 26.5 ? 2 : 1));
  return {
    nivel: soma.maiorNivel,
    variacao: v,
    tendencia,
    tempMedia: tempRec,
    faixaClima,
    casosUlt: soma.casos.length ? soma.casos[soma.casos.length - 1] : 0,
  };
}

function aplicarEstadoNoMapa(uf, dadosEstado) {
  const res = calcularResumoMapa(dadosEstado);
  niveisMapa[uf] = res.nivel;
  resumoMapa[uf] = res;
  const g = document.querySelector('.mapa-uf[data-uf="' + uf + '"]');
  if (g) {
    g.dataset.nivel = String(res.nivel);
    g.dataset.tendencia = res.tendencia;
    if (res.faixaClima) g.dataset.clima = String(res.faixaClima);
    g.setAttribute('aria-label', nomeDoEstado(uf) + ' (' + uf + ') — Maior alerta: ' + NOMES[res.nivel]);
  }
  if (uf === estadoAtual) atualizarInfoMapa(uf);
  atualizarTermometroMapa();
}

function atualizarTermometroMapa() {
  const termo = $('mapa-termometro');
  const legenda = $('mapa-legenda');
  const svg = $('mapa-amazonia');
  if (svg) svg.dataset.camada = camadaMapa;

  const contagem = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let totalMunis = 0;
  Object.values(cacheEstados).forEach((est) => {
    Object.values((est && est.municipios) || {}).forEach((m) => {
      const nv = m.nivel && m.nivel.length ? (m.nivel[m.nivel.length - 1] || 1) : 1;
      if (contagem[nv] !== undefined) {
        contagem[nv]++;
        totalMunis++;
      }
    });
  });

  const elHeroMunis = $('hero-total-munis');
  if (elHeroMunis && totalMunis > 0) {
    elHeroMunis.textContent = totalMunis.toLocaleString('pt-BR') + ' municípios';
  }

  if (termo) {
    if (camadaMapa === 'alerta' && totalMunis > 0) {
      termo.hidden = false;
      termo.setAttribute(
        'aria-label',
        totalMunis + ' municípios monitorados: ' +
        contagem[1] + ' em alerta verde, ' +
        contagem[2] + ' em amarelo, ' +
        contagem[3] + ' em laranja e ' +
        contagem[4] + ' em vermelho.'
      );
      termo.textContent = '';
      const fragTermo = document.createDocumentFragment();
      [1, 2, 3, 4]
        .filter((n) => contagem[n] > 0)
        .forEach((n) => {
          const pct = ((contagem[n] / totalMunis) * 100).toFixed(2);
          const seg = document.createElement('span');
          seg.className = 'termo-seg termo-n' + n;
          seg.style.width = pct + '%';
          seg.title = NOMES[n] + ': ' + contagem[n] + ' municípios';
          fragTermo.appendChild(seg);
        });
      termo.appendChild(fragTermo);
    } else {
      termo.hidden = true;
    }
  }

  if (legenda) {
    const preencherLegenda = (itens) => {
      legenda.textContent = '';
      const frag = document.createDocumentFragment();
      itens.forEach(({ classe, texto }) => {
        const li = document.createElement('li');
        const corSpan = document.createElement('span');
        corSpan.className = 'leg-cor ' + classe;
        corSpan.setAttribute('aria-hidden', 'true');
        li.appendChild(corSpan);
        li.appendChild(document.createTextNode(texto));
        frag.appendChild(li);
      });
      legenda.appendChild(frag);
    };

    if (camadaMapa === 'tendencia') {
      preencherLegenda([
        { classe: 'leg-t-subindo', texto: 'Subindo (+15%)' },
        { classe: 'leg-t-estavel', texto: 'Estável' },
        { classe: 'leg-t-caindo', texto: 'Caindo (-15%)' },
      ]);
    } else if (camadaMapa === 'clima') {
      preencherLegenda([
        { classe: 'leg-c1', texto: 'Abaixo de 26,5 °C' },
        { classe: 'leg-c2', texto: '26,5 a 28,4 °C' },
        { classe: 'leg-c3', texto: '28,5 °C ou mais (alta receptividade)' },
      ]);
    } else {
      const sufixo = (n) => (totalMunis > 0 ? ' · ' + contagem[n] : '');
      preencherLegenda([
        { classe: 'leg-n1', texto: 'Verde (baixo' + sufixo(1) + ')' },
        { classe: 'leg-n2', texto: 'Amarelo (atenção' + sufixo(2) + ')' },
        { classe: 'leg-n3', texto: 'Laranja (alta' + sufixo(3) + ')' },
        { classe: 'leg-n4', texto: 'Vermelho (crítico' + sufixo(4) + ')' },
      ]);
    }
  }
}

function atualizarInfoMapa(uf) {
  const nomeEl = $('mapa-uf-nome');
  const nivelEl = $('mapa-uf-nivel');
  if (!nomeEl || !nivelEl) return;
  nomeEl.textContent = nomeDoEstado(uf) + ' (' + uf + ')';
  const res = resumoMapa[uf];
  if (!res) {
    nivelEl.textContent = 'Carregando…';
    nivelEl.removeAttribute('data-nivel');
    return;
  }

  if (camadaMapa === 'tendencia') {
    const mapaTend = { subindo: ['Tendência: subindo', '4'], estavel: ['Tendência: estável', '2'], caindo: ['Tendência: caindo', '1'] };
    const par = mapaTend[res.tendencia] || mapaTend.estavel;
    const varTxt = res.variacao !== null ? ' (' + (res.variacao > 0 ? '+' : '') + res.variacao + '%)' : '';
    nivelEl.textContent = par[0] + varTxt;
    nivelEl.dataset.nivel = par[1];
  } else if (camadaMapa === 'clima') {
    if (res.tempMedia !== null) {
      nivelEl.textContent = 'Temp. média: ' + res.tempMedia.toFixed(1).replace('.', ',') + ' °C';
      nivelEl.dataset.nivel = String(res.faixaClima === 3 ? 3 : (res.faixaClima === 2 ? 2 : 1));
    } else {
      nivelEl.textContent = 'Clima indisponível';
      nivelEl.removeAttribute('data-nivel');
    }
  } else {
    nivelEl.textContent = NOMES[res.nivel] + ' · ' + res.casosUlt + (res.casosUlt === 1 ? ' caso' : ' casos');
    nivelEl.dataset.nivel = String(res.nivel);
  }
}

function atualizarDestaqueMapa(uf) {
  const svg = $('mapa-amazonia');
  let ativoEl = null;
  document.querySelectorAll('.mapa-uf').forEach((g) => {
    const ehAtivo = g.dataset.uf === uf;
    g.setAttribute('aria-pressed', ehAtivo ? 'true' : 'false');
    if (ehAtivo) ativoEl = g;
  });
  if (svg && ativoEl) svg.appendChild(ativoEl);
  atualizarInfoMapa(uf);
}

async function carregarMapaEstados() {
  if (!indiceEstados || !indiceEstados.estados) return;
  await Promise.allSettled(
    indiceEstados.estados.map(async (est) => {
      const uf = est.sigla;
      if (cacheEstados[uf]) {
        aplicarEstadoNoMapa(uf, cacheEstados[uf]);
        return;
      }
      try {
        const resp = await fetch('data/estados/' + uf + '.json');
        if (!resp.ok) return;
        const dados = await resp.json();
        cacheEstados[uf] = dados;
        aplicarEstadoNoMapa(uf, dados);
      } catch (e) {}
    })
  );
  atualizarDestaqueMapa(estadoAtual);
}

function configurarMapa() {
  const selEstado = $('estado');
  document.querySelectorAll('[data-camada]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nova = btn.dataset.camada;
      if (!nova || nova === camadaMapa) return;
      camadaMapa = nova;
      document.querySelectorAll('[data-camada]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.camada === camadaMapa ? 'true' : 'false');
      });
      atualizarTermometroMapa();
      atualizarInfoMapa(estadoAtual);
    });
  });

  document.querySelectorAll('.mapa-uf').forEach((g) => {
    const uf = g.dataset.uf;
    const selecionar = () => {
      if (!uf) return;
      selEstado.value = uf;
      if (typeof atualizarDropdownEstadoFn === 'function') atualizarDropdownEstadoFn();
      carregarEstado(uf);
      const sec = $('painel-secao');
      if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    g.addEventListener('click', selecionar);
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selecionar();
      }
    });
    g.addEventListener('mouseenter', () => atualizarInfoMapa(uf));
    g.addEventListener('focus', () => atualizarInfoMapa(uf));
    g.addEventListener('mouseleave', () => atualizarInfoMapa(estadoAtual));
    g.addEventListener('blur', () => atualizarInfoMapa(estadoAtual));
  });
}

// ==================== ABAS REAIS (SPA ACESSÍVEL) ====================
function ativarAba(nome, atualizarHash) {
  const normalizado = nome === 'guia' ? 'malaria' : nome;
  const aba = ABAS_VALIDAS.includes(normalizado) ? normalizado : 'painel';
  pararAudio();

  document.querySelectorAll('.aba-btn').forEach((btn) => {
    const ativa = btn.dataset.aba === aba;
    btn.setAttribute('aria-selected', ativa ? 'true' : 'false');
    btn.tabIndex = ativa ? 0 : -1;
  });

  document.querySelectorAll('.aba-conteudo').forEach((sec) => {
    sec.hidden = sec.id !== 'aba-' + aba;
  });

  if (atualizarHash && window.location.hash !== '#' + aba) {
    history.pushState(null, '', '#' + aba);
  }

  if (aba === 'painel' && typeof grafico !== 'undefined' && grafico) {
    requestAnimationFrame(() => grafico.resize());
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
  const btnAtivo = document.querySelector('.aba-btn[data-aba="' + aba + '"]');
  if (btnAtivo) anunciar('Aba ' + btnAtivo.textContent + ' aberta.');
}

function configurarAbas() {
  const botoes = [...document.querySelectorAll('.aba-btn')];
  botoes.forEach((btn, i) => {
    btn.addEventListener('click', () => ativarAba(btn.dataset.aba, true));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const prox = botoes[(i + 1) % botoes.length];
        prox.focus();
        ativarAba(prox.dataset.aba, true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const ant = botoes[(i - 1 + botoes.length) % botoes.length];
        ant.focus();
        ativarAba(ant.dataset.aba, true);
      }
    });
  });

  document.querySelectorAll('[data-ir-aba]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      ativarAba(el.dataset.irAba, true);
    });
  });

  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.replace('#', '');
    if (ABAS_VALIDAS.includes(hash)) ativarAba(hash, false);
  });

  const inicial = window.location.hash.replace('#', '');
  if (ABAS_VALIDAS.includes(inicial) && inicial !== 'painel') {
    ativarAba(inicial, false);
  }
}

// ==================== ÁUDIO OFFLINE (WEB SPEECH API) ====================
function pararAudio() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  if (botaoAudioAtivo) {
    botaoAudioAtivo.setAttribute('aria-pressed', 'false');
    const txt = botaoAudioAtivo.querySelector('#btn-ouvir-txt') || botaoAudioAtivo.querySelector('#btn-ouvir-triagem-txt') || botaoAudioAtivo.querySelector('#btn-ouvir-guia-txt');
    if (txt) {
      txt.textContent = botaoAudioAtivo.id === 'btn-ouvir-triagem'
        ? 'Ouvir orientação'
        : (botaoAudioAtivo.id === 'btn-ouvir-guia' ? 'Ouvir guia' : 'Ouvir resumo');
    }
    botaoAudioAtivo = null;
  }
}

function falarTexto(texto, btn, textoFalando) {
  if (!('speechSynthesis' in window)) {
    anunciar('Seu navegador não suporta leitura em áudio.');
    return;
  }
  const jaEstavaNeste = botaoAudioAtivo === btn;
  pararAudio();
  if (jaEstavaNeste) return;

  const fala = new SpeechSynthesisUtterance(texto);
  fala.lang = 'pt-BR';
  fala.rate = 0.98;
  const vozes = window.speechSynthesis.getVoices();
  const vozPt = vozes.find((v) => v.lang && v.lang.toLowerCase().startsWith('pt-br')) ||
                vozes.find((v) => v.lang && v.lang.toLowerCase().startsWith('pt'));
  if (vozPt) fala.voice = vozPt;

  botaoAudioAtivo = btn;
  btn.setAttribute('aria-pressed', 'true');
  const spanTxt = btn.querySelector('#btn-ouvir-txt') || btn.querySelector('#btn-ouvir-triagem-txt') || btn.querySelector('#btn-ouvir-guia-txt');
  if (spanTxt) spanTxt.textContent = textoFalando;
  else btn.textContent = textoFalando;

  fala.onend = () => pararAudio();
  fala.onerror = () => pararAudio();
  window.speechSynthesis.speak(fala);
}

// ==================== LINKS UBS/UPA, WHATSAPP E CARD PNG ====================
function atualizarLinksUBS() {
  const local = modoEstadoInteiro ? estadoAtual : (municipioAtual + ' ' + estadoAtual);
  const url = 'https://www.google.com/maps/search/' + encodeURIComponent('UBS ou UPA em ' + local);
  ['btn-ubs-painel', 'btn-ubs-triagem', 'btn-ubs-malaria'].forEach((id) => {
    const el = $(id);
    if (el) el.href = url;
  });
}

function compartilharWhatsApp() {
  if (!ultimoPainel) return;
  const varTxt = ultimoPainel.variacao === null
    ? ultimoPainel.frase
    : (ultimoPainel.variacao > 0 ? '+' : '') + ultimoPainel.variacao + '% (' + ultimoPainel.frase.toLowerCase() + ')';
  const acoesTxt = ultimoPainel.acoes.slice(0, 2).map((a) => '• ' + a).join('\n');
  const link = window.location.origin && window.location.origin !== 'null'
    ? window.location.origin + window.location.pathname
    : 'https://ticiacruzcosta.github.io/radar-da-amazonia/';
  const msg =
    '🌿 *Radar da Amazônia — Alerta de Dengue*\n' +
    '📍 *Local:* ' + ultimoPainel.rotulo + '\n' +
    '🚨 *Situação:* ' + ultimoPainel.rotuloNivel + '\n' +
    '📈 *Tendência (últimas 3 sem.):* ' + varTxt + '\n\n' +
    '*O que fazer agora:*\n' + acoesTxt + '\n\n' +
    'Veja o painel completo (funciona até sem internet):\n' + link;

  window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
}

function quebrarLinhasCanvas(ctx, texto, maxLargura) {
  const palavras = texto.split(' ');
  const linhas = [];
  let atual = '';
  palavras.forEach((p) => {
    const teste = atual ? atual + ' ' + p : p;
    if (ctx.measureText(teste).width > maxLargura && atual) {
      linhas.push(atual);
      atual = p;
    } else {
      atual = teste;
    }
  });
  if (atual) linhas.push(atual);
  return linhas;
}

function baixarCardAlerta() {
  if (!ultimoPainel) return;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  const cor = CORES[ultimoPainel.nivel] || CORES[1];

  // Fundo papel amazônico
  ctx.fillStyle = '#F3EFE6';
  ctx.fillRect(0, 0, 1080, 1080);

  // Faixa superior
  ctx.fillStyle = '#4B6439';
  ctx.fillRect(0, 0, 1080, 150);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 44px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillText('Radar da Amazônia', 70, 88);
  ctx.font = '500 24px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = '#E2EAD6';
  ctx.fillText('Boletim comunitário de dengue · Amazônia Legal', 70, 126);

  // Cartão central
  ctx.fillStyle = '#FCFBF7';
  ctx.fillRect(60, 195, 960, 760);
  ctx.strokeStyle = 'rgba(38,51,32,0.14)';
  ctx.lineWidth = 3;
  ctx.strokeRect(60, 195, 960, 760);

  // Barra lateral do nível
  ctx.fillStyle = cor;
  ctx.fillRect(60, 195, 18, 760);

  // Local
  ctx.fillStyle = '#263320';
  ctx.font = '800 50px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillText(ultimoPainel.rotulo, 115, 285);

  // Pílula de nível
  ctx.fillStyle = cor;
  ctx.fillRect(115, 315, 380, 62);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 28px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillText(ultimoPainel.rotuloNivel.toUpperCase(), 140, 356);

  // Tendência
  const varTxt = ultimoPainel.variacao === null
    ? ultimoPainel.frase
    : (ultimoPainel.variacao > 0 ? '+' : '') + ultimoPainel.variacao + '% nas últimas 3 semanas — ' + ultimoPainel.frase;
  ctx.fillStyle = '#55624C';
  ctx.font = '600 30px system-ui, -apple-system, "Segoe UI", sans-serif';
  let y = 445;
  quebrarLinhasCanvas(ctx, varTxt, 860).forEach((linha) => {
    ctx.fillText(linha, 115, y);
    y += 42;
  });

  // Ações práticas
  y += 28;
  ctx.fillStyle = '#263320';
  ctx.font = '800 32px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillText('O que fazer agora:', 115, y);
  y += 48;

  ctx.font = '500 28px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = '#263320';
  ultimoPainel.acoes.slice(0, 3).forEach((acao) => {
    quebrarLinhasCanvas(ctx, '• ' + acao, 850).forEach((linha) => {
      ctx.fillText(linha, 115, y);
      y += 38;
    });
    y += 14;
  });

  // Rodapé
  ctx.fillStyle = '#55624C';
  ctx.font = '500 22px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillText((ultimoPainel.atualizado || 'Dados públicos InfoDengue') + ' · Não substitui profissional de saúde.', 70, 1020);

  const link = document.createElement('a');
  const slug = normalizar(ultimoPainel.rotulo).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  link.download = 'radar-amazonia-' + (slug || 'alerta') + '.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
  anunciar('Imagem do alerta baixada com sucesso.');
}

function configurarAcoesPainel() {
  const btnOuvir = $('btn-ouvir');
  if (btnOuvir) {
    if (!('speechSynthesis' in window)) {
      btnOuvir.hidden = true;
    } else {
      btnOuvir.addEventListener('click', () => {
        if (!ultimoPainel) return;
        const varTxt = ultimoPainel.variacao === null
          ? ultimoPainel.frase
          : ultimoPainel.frase + ', com variação de ' + ultimoPainel.variacao + ' por cento nas últimas 3 semanas.';
        const texto =
          'Resumo do Radar da Amazônia para ' + ultimoPainel.rotulo + '. ' +
          'Situação atual: ' + ultimoPainel.rotuloNivel + '. ' +
          varTxt + ' ' +
          'O que fazer agora: ' + ultimoPainel.acoes.join(' ');
        falarTexto(texto, btnOuvir, 'Parar áudio');
      });
    }
  }

  const btnWhats = $('btn-whatsapp');
  if (btnWhats) btnWhats.addEventListener('click', compartilharWhatsApp);

  const btnCard = $('btn-baixar-card');
  if (btnCard) btnCard.addEventListener('click', baixarCardAlerta);

  const btnOuvirGuia = $('btn-ouvir-guia');
  if (btnOuvirGuia) {
    if (!('speechSynthesis' in window)) {
      btnOuvirGuia.hidden = true;
    } else {
      btnOuvirGuia.addEventListener('click', () => {
        const resumoGuia =
          'Guia rápido de Dengue e Malária na Amazônia. ' +
          'Dengue: transmitida pelo mosquito Aedes aegypti, comum em áreas urbanas. Sintomas: febre alta repentina, dor atrás dos olhos, dor no corpo e manchas vermelhas. Beba bastante líquido, não tome aspirina ou anti-inflamatórios sem receita e procure uma UBS. ' +
          'Malária: comum após ir a áreas de mata, rio ou zona rural. Sintomas: febre que vai e volta, calafrios fortes e suor intenso. O teste rápido e o tratamento são gratuitos no SUS. Tome todos os comprimidos até o fim.';
        falarTexto(resumoGuia, btnOuvirGuia, 'Parar áudio');
      });
    }
  }
}

// ==================== TRIAGEM EDUCATIVA (ABA SINTOMAS) ====================
function configurarTriagem() {
  const respostas = {};
  const botoes = document.querySelectorAll('.btn-triagem');
  const resBox = $('triagem-resultado');
  const progEl = $('triagem-progresso');

  const atualizarProgressoTriagem = () => {
    const qtd = Object.keys(respostas).length;
    const pct = Math.round((qtd / 5) * 100);
    if (progEl) progEl.textContent = qtd + ' de 5 perguntas respondidas';
    const pctEl = $('triagem-pct');
    if (pctEl) pctEl.textContent = pct + '%';
    const fill = $('triagem-fill');
    if (fill) fill.style.width = pct + '%';
    const barra = $('triagem-barra');
    if (barra) barra.setAttribute('aria-valuenow', String(qtd));
  };

  botoes.forEach((btn) => {
    btn.addEventListener('click', () => {
      const perg = btn.dataset.perg;
      respostas[perg] = btn.dataset.val;
      document.querySelectorAll('.btn-triagem[data-perg="' + perg + '"]').forEach((b) => {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      atualizarProgressoTriagem();
    });
  });

  const limpar = () => {
    Object.keys(respostas).forEach((k) => delete respostas[k]);
    botoes.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    resBox.hidden = true;
    atualizarProgressoTriagem();
    pararAudio();
  };

  $('btn-limpar-triagem').addEventListener('click', limpar);
  $('btn-refazer-triagem').addEventListener('click', () => {
    limpar();
    $('triagem-perguntas').scrollIntoView({ behavior: 'smooth' });
  });

  $('btn-ver-resultado').addEventListener('click', () => {
    const obrigatorias = ['alarme', 'febre', 'calafrios', 'mata', 'dorCorpo'];
    const faltam = obrigatorias.filter((k) => !respostas[k]);
    if (faltam.length > 0) {
      anunciar('Responda todas as 5 perguntas para ver a orientação.');
      resBox.hidden = false;
      resBox.dataset.urgencia = '2';
      $('triagem-selo').textContent = 'Faltam respostas';
      $('triagem-selo').dataset.nivel = '2';
      $('triagem-titulo').textContent = 'Responda todas as 5 perguntas acima';
      $('triagem-texto').textContent = 'Faltam ' + faltam.length + ' pergunta(s) para gerarmos uma orientação mais segura.';
      preencherLista($('triagem-passos'), ['Marque "Sim" ou "Não" em cada item acima e clique novamente em "Ver orientação".']);
      return;
    }

    let urgencia = 1;
    let selo = 'Sem sinais no momento';
    let titulo = 'Sem sintomas suspeitos relatados';
    let texto = 'Pelas respostas, não há sinais imediatos de dengue ou malária agora. Aproveite para reforçar a prevenção em casa.';
    let passos = [
      'Faça o checklist semanal de 10 minutos na aba Prevenção.',
      'Use repelente e evite água parada no quintal.',
      'Se surgir febre ou mal-estar nos próximos dias, procure uma UBS.'
    ];

    if (respostas.alarme === 'sim') {
      urgencia = 4;
      selo = 'Urgência imediata';
      titulo = 'Procure uma UPA ou pronto-socorro AGORA';
      texto = 'Você marcou presença de sinais de alarme. Esses sintomas exigem avaliação médica imediata e não devem esperar.';
      passos = [
        'Vá agora mesmo à UPA, hospital ou pronto-socorro mais próximo (ou ligue 192 – SAMU).',
        'Não tome aspirina, ibuprofeno ou outros anti-inflamatórios por conta própria.',
        'Se conseguir beber líquidos sem vomitar, mantenha hidratação no caminho.'
      ];
    } else if (respostas.febre === 'sim' && (respostas.calafrios === 'sim' || respostas.mata === 'sim')) {
      urgencia = 3;
      selo = 'Atenção: investigar malária e dengue';
      titulo = 'Procure uma UBS hoje e peça teste de malária';
      texto = 'Febre com calafrios/suor ou após contato com mata, rio, zona rural ou garimpo na Amazônia pede investigação rápida de malária (e também dengue).';
      passos = [
        'Procure a UBS ou posto de malária ainda hoje: o teste rápido e a gota espessa são gratuitos no SUS.',
        'Conte ao profissional de saúde sobre áreas de mata, rio ou viagem recente.',
        'Não se automedique antes do exame e beba bastante líquido.'
      ];
    } else if (respostas.febre === 'sim' && respostas.dorCorpo === 'sim') {
      urgencia = 2;
      selo = 'Atenção: suspeita de dengue';
      titulo = 'Procure uma UBS para avaliação de dengue';
      texto = 'Febre acompanhada de dor atrás dos olhos, dor no corpo ou manchas vermelhas são sinais frequentes de dengue.';
      passos = [
        'Procure uma UBS para avaliação clínica e orientação de hidratação.',
        'Beba bastante água, soro caseiro ou sucos naturais e faça repouso.',
        'Evite aspirina e anti-inflamatórios (como ibuprofeno ou diclofenaco) sem receita médica.',
        'Volte imediatamente à UPA se surgir dor forte na barriga, vômitos contínuos ou sangramento.'
      ];
    } else if (respostas.febre === 'sim' || respostas.dorCorpo === 'sim') {
      urgencia = 2;
      selo = 'Atenção: observar e avaliar';
      titulo = 'Procure uma UBS para avaliação';
      texto = 'Febre ou dores no corpo podem indicar o início de dengue ou malária. Uma avaliação na UBS ajuda a identificar cedo e orientar o cuidado certo.';
      passos = [
        'Agende ou procure atendimento na UBS mais próxima.',
        'Mantenha boa hidratação e repouso.',
        'Fique atento aos sinais de alarme (dor forte na barriga, vômitos, tontura ou sangramento).'
      ];
    }

    resBox.hidden = false;
    resBox.dataset.urgencia = String(urgencia);
    $('triagem-selo').textContent = selo;
    $('triagem-selo').dataset.nivel = String(urgencia);
    $('triagem-titulo').textContent = titulo;
    $('triagem-texto').textContent = texto;
    preencherLista($('triagem-passos'), passos);
    resBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    $('triagem-titulo').focus({ preventScroll: true });
    anunciar('Orientação gerada: ' + titulo);
  });

  const btnOuvirTriagem = $('btn-ouvir-triagem');
  if (btnOuvirTriagem) {
    if (!('speechSynthesis' in window)) {
      btnOuvirTriagem.hidden = true;
    } else {
      btnOuvirTriagem.addEventListener('click', () => {
        const itens = [...$('triagem-passos').querySelectorAll('li')].map((li) => li.textContent).join(' ');
        const msg = $('triagem-titulo').textContent + '. ' + $('triagem-texto').textContent + ' ' + itens;
        falarTexto(msg, btnOuvirTriagem, 'Parar áudio');
      });
    }
  }
}

// ==================== CHECKLIST SEMANAL (ABA PREVENÇÃO) ====================
function configurarChecklist() {
  const CHAVE = 'radar_checklist_v1';
  const checks = [...document.querySelectorAll('#checklist-lista input[type="checkbox"]')];
  if (!checks.length) return;

  let ultimaData = '';

  const atualizarUI = () => {
    const marcados = checks.filter((c) => c.checked).length;
    const total = checks.length;
    const pct = Math.round((marcados / total) * 100);
    $('checklist-status').textContent = marcados + ' de ' + total + ' itens concluídos esta semana.';
    const pctEl = $('checklist-pct');
    if (pctEl) pctEl.textContent = pct + '%';
    const dataEl = $('checklist-data');
    if (dataEl) dataEl.textContent = ultimaData ? 'Última vistoria registrada: ' + ultimaData : '';
    $('checklist-fill').style.width = pct + '%';
    $('checklist-barra').setAttribute('aria-valuenow', String(marcados));

    const gabi = $('checklist-gabi');
    if (marcados === 0) {
      gabi.textContent = 'Vamos começar! Marque cada item depois de conferir em casa.';
    } else if (marcados < total) {
      gabi.textContent = 'Muito bem! Faltam só ' + (total - marcados) + ' item(ns) para deixar sua casa protegida esta semana.';
    } else {
      gabi.textContent = 'Parabéns! Casa protegida esta semana! O Gabi e sua comunidade agradecem.';
    }
  };

  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE) || '{}');
    checks.forEach((c) => {
      c.checked = Boolean(salvo[c.dataset.check]);
    });
    if (typeof salvo._ultimaData === 'string') ultimaData = salvo._ultimaData;
  } catch (e) {}

  checks.forEach((c) => {
    c.addEventListener('change', () => {
      const estado = {};
      checks.forEach((item) => { estado[item.dataset.check] = item.checked; });
      const temMarcado = checks.some((item) => item.checked);
      ultimaData = temMarcado ? new Date().toLocaleDateString('pt-BR') : '';
      if (ultimaData) estado._ultimaData = ultimaData;
      try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch (e) {}
      atualizarUI();
    });
  });

  $('btn-limpar-checklist').addEventListener('click', () => {
    checks.forEach((c) => { c.checked = false; });
    ultimaData = '';
    try { localStorage.removeItem(CHAVE); } catch (e) {}
    atualizarUI();
    anunciar('Checklist semanal reiniciado.');
  });

  atualizarUI();
}

// ==================== QUIZ MITO OU VERDADE (ABA PERGUNTAS) ====================
function configurarQuiz() {
  const cards = [...document.querySelectorAll('.quiz-card')];
  if (!cards.length) return;

  const atualizarPlacar = () => {
    const resp = cards.filter((c) => c.dataset.respondido === '1').length;
    const certos = cards.filter((c) => c.classList.contains('acertou')).length;
    const pct = Math.round((resp / cards.length) * 100);
    $('quiz-placar').textContent = 'Respondidas: ' + resp + ' de ' + cards.length + ' · Acertos: ' + certos;
    const fill = $('quiz-fill');
    if (fill) fill.style.width = pct + '%';
    const barra = $('quiz-barra');
    if (barra) barra.setAttribute('aria-valuenow', String(resp));

    const fim = $('quiz-final');
    if (fim) {
      if (resp === cards.length) {
        fim.textContent = certos === cards.length
          ? 'Parabéns! Você acertou todas (' + certos + ' de ' + cards.length + '). Compartilhe esse cuidado com sua família!'
          : 'Você concluiu o quiz com ' + certos + ' de ' + cards.length + ' acertos. Vale revisar as explicações acima!';
        fim.hidden = false;
      } else {
        fim.hidden = true;
        fim.textContent = '';
      }
    }
  };

  cards.forEach((card) => {
    const correta = card.dataset.resposta;
    const botoes = [...card.querySelectorAll('.btn-quiz')];
    const fb = card.querySelector('.quiz-feedback');
    const st = card.querySelector('.quiz-status');

    botoes.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (card.dataset.respondido === '1') return;
        card.dataset.respondido = '1';
        const acertou = btn.dataset.escolha === correta;
        card.classList.add(acertou ? 'acertou' : 'errou');
        btn.classList.add(acertou ? 'escolhido-certo' : 'escolhido-errado');
        botoes.forEach((b) => { b.disabled = true; });
        st.textContent = acertou ? 'Você acertou!' : 'Quase lá! Veja a explicação:';
        fb.hidden = false;
        atualizarPlacar();
        anunciar(st.textContent);
      });
    });
  });

  $('btn-reiniciar-quiz').addEventListener('click', () => {
    cards.forEach((card) => {
      delete card.dataset.respondido;
      card.classList.remove('acertou', 'errou');
      card.querySelectorAll('.btn-quiz').forEach((b) => {
        b.disabled = false;
        b.classList.remove('escolhido-certo', 'escolhido-errado');
      });
      card.querySelector('.quiz-feedback').hidden = true;
    });
    atualizarPlacar();
    anunciar('Quiz reiniciado.');
  });

  atualizarPlacar();
}

function atualizarOnline() { $('offline').hidden = navigator.onLine; }
window.addEventListener('online', atualizarOnline);
window.addEventListener('offline', atualizarOnline);
atualizarOnline();

function configurarTamanhoFonte() {
  const niveis = [100, 112.5, 125];
  const bMenor = $('btn-fonte-menor');
  const bPadrao = $('btn-fonte-padrao');
  const bMaior = $('btn-fonte-maior');
  if (!bMenor || !bPadrao || !bMaior) return;

  let idx = 0;
  try {
    const salvo = Number(localStorage.getItem(CHAVE_FONTE));
    if (salvo >= 0 && salvo < niveis.length) idx = salvo;
  } catch (e) {}

  const aplicar = (anunciarMudanca) => {
    document.documentElement.style.fontSize = niveis[idx] + '%';
    bMenor.disabled = idx === 0;
    bMaior.disabled = idx === niveis.length - 1;
    bPadrao.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
    bMaior.setAttribute('aria-pressed', idx > 0 ? 'true' : 'false');
    try { localStorage.setItem(CHAVE_FONTE, String(idx)); } catch (e) {}
    if (anunciarMudanca) anunciar('Tamanho do texto ajustado para ' + niveis[idx] + '%.');
  };

  bMenor.addEventListener('click', () => { if (idx > 0) { idx--; aplicar(true); } });
  bPadrao.addEventListener('click', () => { idx = 0; aplicar(true); });
  bMaior.addEventListener('click', () => { if (idx < niveis.length - 1) { idx++; aplicar(true); } });
  aplicar(false);
}

function configurarTema() {
  const btn = $('btn-tema');
  const txt = $('btn-tema-txt');
  const metaTema = document.querySelector('meta[name="theme-color"]');
  if (!btn || !txt) return;

  const icLua = '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>';
  const icSol = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';

  let escuro = document.documentElement.dataset.tema === 'escuro';
  try {
    const salvo = localStorage.getItem(CHAVE_TEMA);
    if (salvo === 'escuro' || salvo === 'claro') escuro = salvo === 'escuro';
    else if (window.matchMedia) escuro = window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch (e) {}

  const aplicar = (salvar, anunciarMudanca) => {
    if (escuro) document.documentElement.dataset.tema = 'escuro';
    else delete document.documentElement.dataset.tema;

    btn.setAttribute('aria-pressed', escuro ? 'true' : 'false');
    btn.setAttribute('aria-label', escuro ? 'Ativar tema claro' : 'Ativar tema escuro');
    txt.textContent = escuro ? 'Claro' : 'Escuro';
    const svg = btn.querySelector('.ic-tema');
    if (svg) svg.innerHTML = escuro ? icSol : icLua;
    if (metaTema) metaTema.setAttribute('content', escuro ? '#121911' : '#4B6439');

    if (ultimoPainel) {
      const novaCor = corDoNivel(ultimoPainel.nivel);
      document.documentElement.style.setProperty('--cor-nivel', novaCor);
      if (typeof redesenharGraficoTema === 'function') redesenharGraficoTema(novaCor);
      renderizarComparacaoEstado(estadoAtual);
    } else if (typeof redesenharGraficoTema === 'function') {
      redesenharGraficoTema();
    }

    if (salvar) {
      try { localStorage.setItem(CHAVE_TEMA, escuro ? 'escuro' : 'claro'); } catch (e) {}
    }
    if (anunciarMudanca) anunciar(escuro ? 'Tema escuro ativado.' : 'Tema claro ativado.');
  };

  btn.addEventListener('click', () => {
    escuro = !escuro;
    aplicar(true, true);
  });
  aplicar(false, false);
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
configurarTema();
configurarTamanhoFonte();
configurarAbas();
configurarEventos();
configurarMapa();
configurarAcoesPainel();
configurarTriagem();
configurarChecklist();
configurarQuiz();
carregar();

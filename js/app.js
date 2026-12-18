// Radar da Amazônia – lógica principal (estado + busca de município + visão Estado inteiro)
const CORES = { 1: '#2F6427', 2: '#7A5900', 3: '#9E4212', 4: '#9E2A1C' };
const NOMES = { 1: 'Alerta verde', 2: 'Alerta amarelo', 3: 'Alerta laranja', 4: 'Alerta vermelho' };
const OPCAO_ESTADO_INTEIRO = 'Estado inteiro';

let indiceEstados = null;
let orient = null;
let estadoAtual = 'RO';
let municipioAtual = 'Porto Velho';
let modoEstadoInteiro = false;
let municipiosDoEstado = [];
let tentarNovamenteFn = null;
const cacheEstados = {};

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
    campoMuni.value = encontrado;
    if (encontrado === OPCAO_ESTADO_INTEIRO) {
      mostrarEstadoInteiro(estadoAtual);
    } else {
      mostrar(estadoAtual, encontrado);
    }
    return true;
  };

  campoMuni.addEventListener('input', () => aplicarBusca(false));
  campoMuni.addEventListener('change', () => aplicarBusca(true));
  campoMuni.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!aplicarBusca(true)) {
        anunciar('Município não encontrado neste estado. Escolha uma opção da lista.');
      }
    }
  });
  campoMuni.addEventListener('blur', () => {
    if (!encontrarOpcao(campoMuni.value, false)) {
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
}

async function carregar() {
  limparErro();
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

  const inicial = estados.some((est) => est.sigla === 'RO') ? 'RO' : estados[0].sigla;
  selEstado.value = inicial;
  montarDropdownEstado(selEstado, estados);

  await carregarEstado(inicial, inicial === 'RO' ? 'Porto Velho' : null);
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
  wrap.append(btn, menu);
  selEstado.insertAdjacentElement('afterend', wrap);
}

async function carregarEstado(uf, municipioPreferido) {
  const selEstado = $('estado');
  const campoMuni = $('municipio');
  const datalist = $('lista-municipios');
  const painel = $('painel');
  const infoEstado = indiceEstados.estados.find((est) => est.sigla === uf);
  const nomeEstado = infoEstado ? infoEstado.nome : uf;

  limparErro();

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

// Soma os casos reais de todos os municípios disponíveis do estado por semana.
function somarEstado(dadosEstado) {
  const nomes = Object.keys(dadosEstado.municipios || {}).sort(ordenarPt);
  const somaPorSemana = {};
  let maiorNivel = 1;

  nomes.forEach((nome) => {
    const m = dadosEstado.municipios[nome];
    m.semanas.forEach((se, i) => {
      somaPorSemana[se] = (somaPorSemana[se] || 0) + (Number(m.casos[i]) || 0);
    });
    const ultimoNivel = m.nivel[m.nivel.length - 1] || 1;
    if (ultimoNivel > maiorNivel) maiorNivel = ultimoNivel;
  });

  const semanas = Object.keys(somaPorSemana).sort((a, b) => chaveSemana(a) - chaveSemana(b));
  const casos = semanas.map((se) => somaPorSemana[se]);
  return { semanas, casos, maiorNivel, nomes };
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

function renderizarPainel({ rotuloMini, titulo, subtitulo, nivel, rotuloNivel, semanas, casos, avisoEscopo }) {
  const cor = CORES[nivel] || CORES[1];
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

  $('anel').style.setProperty('--pct', v === null ? 0 : Math.min(Math.abs(v), 100));
  $('anel-val').textContent = v === null ? '–' : (v > 0 ? '+' : '') + v + '%';
  $('anel-lbl').textContent = v === null ? 'Sem tendência' : v > 15 ? 'Casos em alta' : v < -15 ? 'Casos em queda' : 'Casos estáveis';

  const semRec = semanas.slice(-8);
  const casRec = casos.slice(-8);
  desenharGrafico(semRec, casRec, cor);

  // Descrição textual acessível do gráfico para leitores de tela
  const descEl = $('grafico-desc');
  const canvasEl = $('grafico');
  if (descEl && canvasEl) {
    const tendenciaTxt = v === null ? 'sem tendência definida' : (v > 0 ? '+' : '') + v + '% (' + frase(v).toLowerCase() + ')';
    const serieTxt = semRec.map((s, i) => s + ': ' + casRec[i] + ' casos').join('; ');
    const resumoGrafico =
      'Gráfico de casos semanais de dengue em ' + rotuloMini + '. ' +
      rotuloNivel + '. Tendência: ' + tendenciaTxt + '. ' +
      'Valores das últimas ' + semRec.length + ' semanas: ' + serieTxt + '.';
    descEl.textContent = resumoGrafico;
    canvasEl.setAttribute('aria-label', 'Gráfico de casos de dengue em ' + rotuloMini + ', ' + rotuloNivel);
  }
  const o = orient.niveis[nivel];
  $('o-texto').textContent = o.texto;
  preencherLista($('o-acoes'), o.acoes.slice(0, 3));
  preencherLista($('o-sinais'), orient.sinais_de_alarme.slice(0, 4));
  atualizarBotaoEstadoInteiro();
}

function mostrar(uf, nome) {
  const dadosEstado = cacheEstados[uf];
  if (!dadosEstado || !dadosEstado.municipios[nome]) return;
  modoEstadoInteiro = false;
  municipioAtual = nome;

  const m = dadosEstado.municipios[nome];
  const rotulo = nome + ' (' + uf + ')';
  const nivel = m.nivel[m.nivel.length - 1] || 1;

  renderizarPainel({
    rotuloMini: rotulo,
    titulo: 'Painel: ' + rotulo,
    subtitulo: 'Situação em ' + rotulo,
    nivel,
    rotuloNivel: NOMES[nivel],
    semanas: m.semanas,
    casos: m.casos,
    avisoEscopo: '',
  });
}

function mostrarEstadoInteiro(uf) {
  const dadosEstado = cacheEstados[uf];
  if (!dadosEstado) return;
  modoEstadoInteiro = true;

  const { semanas, casos, maiorNivel, nomes } = somarEstado(dadosEstado);
  const nomeEstado = dadosEstado.nome || uf;
  const qtd = nomes.length;
  const plural = qtd === 1 ? '1 município incluído' : qtd + ' municípios incluídos';

  renderizarPainel({
    rotuloMini: nomeEstado + ' (' + uf + ') – soma parcial',
    titulo: 'Painel: ' + nomeEstado + ' (' + uf + ') – Estado inteiro',
    subtitulo: 'Soma de ' + plural + ' no painel',
    nivel: maiorNivel,
    rotuloNivel: 'Maior alerta: ' + NOMES[maiorNivel],
    semanas,
    casos,
    avisoEscopo:
      'Atenção: esta soma considera apenas ' +
      (qtd === 1 ? 'o município incluído' : 'os ' + qtd + ' municípios incluídos') +
      ' no painel (' + nomes.join(', ') + '), não representa o total oficial do estado inteiro.',
  });
  anunciar('Exibindo visão Estado inteiro de ' + nomeEstado + ', somando ' + plural + ' no painel.');
}

function atualizarOnline() { $('offline').hidden = navigator.onLine; }
window.addEventListener('online', atualizarOnline);
window.addEventListener('offline', atualizarOnline);
atualizarOnline();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
configurarEventos();
carregar();

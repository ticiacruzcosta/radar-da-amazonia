// Gráficos do Radar da Amazônia: Casos + Alertas semanais + Média, Clima × Casos e Ritmo (Rt)
let grafico = null;
let ultimosDadosGrafico = null;

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const CORES_BARRA_CLARO = { 1: '#5C8F4D', 2: '#C79B23', 3: '#D97236', 4: '#C44536' };
const CORES_BARRA_ESCURO = { 1: '#64B35B', 2: '#DFB247', 3: '#EA8B50', 4: '#EB6D61' };
const NOMES_ALERTA = { 1: 'Alerta verde', 2: 'Alerta amarelo', 3: 'Alerta laranja', 4: 'Alerta vermelho' };

function dataDaSemanaEpi(se) {
  const m = String(se).match(/(\d+)\/(\d+)/);
  if (!m) return null;
  const sem = Number(m[1]);
  const ano = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  if (!sem || !ano) return null;
  const jan4 = new Date(Date.UTC(ano, 0, 4));
  const diaSem = jan4.getUTCDay();
  const inicioSem1 = new Date(jan4.getTime() - diaSem * 86400000);
  return new Date(inicioSem1.getTime() + (sem - 1) * 7 * 86400000);
}

function formatarDataCurta(se) {
  const d = dataDaSemanaEpi(se);
  if (!d) return String(se);
  const dia = String(d.getUTCDate()).padStart(2, '0');
  return dia + ' ' + MESES_CURTOS[d.getUTCMonth()];
}

function formatarDataCompleta(se, ehUltima) {
  const d = dataDaSemanaEpi(se);
  if (!d) return ehUltima ? se + ' (atual)' : se;
  const dia = String(d.getUTCDate()).padStart(2, '0');
  return 'Semana de ' + dia + ' de ' + MESES_CURTOS[d.getUTCMonth()] + '. de ' + d.getUTCFullYear() + (ehUltima ? ' (atual)' : '');
}

const pluginValoresBarras = {
  id: 'valoresBarras',
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || !opts.ativo) return;
    const meta = chart.getDatasetMeta(0);
    if (!meta || !meta.data || meta.data.length > 10) return;
    const escuro = document.documentElement.dataset.tema === 'escuro';
    const corAtual = opts.corAtual || (escuro ? '#E2EAD6' : '#1F2B1A');
    const { ctx } = chart;
    const total = meta.data.length;
    const fundoCard = escuro ? '#202C1F' : '#FFFFFF';
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = fundoCard;
    meta.data.forEach((barra, i) => {
      const val = chart.data.datasets[0].data[i];
      if (val === null || val === undefined) return;
      const ehUltima = i === total - 1;
      const yTxt = Math.max(14, barra.y - 6);
      ctx.font = (ehUltima ? '800 12px ' : '600 11px ') + 'system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.strokeText(String(val), barra.x, yTxt);
      ctx.fillStyle = ehUltima ? corAtual : (escuro ? '#B3C1AB' : '#4E5B46');
      ctx.fillText(String(val), barra.x, yTxt);
    });
    ctx.restore();
  }
};

const pluginLinhaReferencia = {
  id: 'linhaReferencia',
  beforeDatasetsDraw(chart, _args, ref) {
    if (!ref || !ref.ativo || !chart.scales.y) return;
    const { ctx, chartArea, scales: { y } } = chart;
    const yPos = y.getPixelForValue(ref.valor);
    if (ref.faixas && yPos >= chartArea.top && yPos <= chartArea.bottom) {
      ctx.save();
      ctx.fillStyle = ref.corAcima;
      ctx.fillRect(chartArea.left, chartArea.top, chartArea.right - chartArea.left, yPos - chartArea.top);
      ctx.fillStyle = ref.corAbaixo;
      ctx.fillRect(chartArea.left, yPos, chartArea.right - chartArea.left, chartArea.bottom - yPos);
      ctx.restore();
    }
  },
  afterDatasetsDraw(chart, _args, ref) {
    if (!ref || !ref.ativo || !chart.scales.y) return;
    const { ctx, chartArea, scales: { y } } = chart;
    const yPos = y.getPixelForValue(ref.valor);
    if (yPos < chartArea.top - 4 || yPos > chartArea.bottom + 4) return;
    const escuro = document.documentElement.dataset.tema === 'escuro';
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = ref.cor;
    ctx.moveTo(chartArea.left, yPos);
    ctx.lineTo(chartArea.right, yPos);
    ctx.stroke();
    ctx.setLineDash([]);

    // Etiqueta legível para a linha de referência (fora da área das barras quando etiquetaFora=true)
    ctx.font = '700 10.5px system-ui, -apple-system, "Segoe UI", sans-serif';
    const texto = ref.rotulo || '';
    const larguraTexto = ctx.measureText(texto).width;
    const padX = 6;
    const boxW = larguraTexto + padX * 2;
    const boxH = 18;
    const boxX = ref.etiquetaFora
      ? chartArea.right + 6
      : chartArea.right - boxW - 2;
    const boxY = ref.etiquetaFora
      ? Math.min(Math.max(chartArea.top, yPos - boxH / 2), chartArea.bottom - boxH)
      : Math.max(chartArea.top + 2, yPos - boxH - 4);
    ctx.fillStyle = escuro ? 'rgba(24, 34, 23, 0.92)' : 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(boxX, boxY, boxW, boxH, 5);
    else ctx.rect(boxX, boxY, boxW, boxH);
    ctx.fill();
    ctx.fillStyle = ref.corTexto || ref.cor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, boxX + padX, boxY + boxH / 2 + 0.5);
    ctx.restore();
  }
};

function desenharGrafico(opcoes) {
  ultimosDadosGrafico = { ...opcoes };
  if (grafico) grafico.destroy();

  const {
    semanas = [],
    casos = [],
    niveis = [],
    temp = [],
    umid = [],
    rt = [],
    incidencia = [],
    cor = '#2F6427',
    modo = 'casos',
  } = opcoes;

  const escuro = document.documentElement.dataset.tema === 'escuro';
  const paletaBarras = escuro ? CORES_BARRA_ESCURO : CORES_BARRA_CLARO;
  const barraNeutra = escuro ? 'rgba(179, 193, 171, 0.25)' : 'rgba(75, 100, 57, 0.22)';
  const tickCor = escuro ? '#B3C1AB' : '#5C6953';
  const baseCor = escuro ? 'rgba(226, 234, 214, 0.16)' : 'rgba(38, 51, 32, 0.12)';
  const gridCor = escuro ? 'rgba(226, 234, 214, 0.08)' : 'rgba(38, 51, 32, 0.07)';
  const canvas = document.getElementById('grafico');
  if (!canvas) return;

  const rotulos = semanas.map((s, i) => {
    const dt = formatarDataCurta(s);
    return i === semanas.length - 1 ? [dt, 'atual'] : dt;
  });

  const tooltipBase = {
    backgroundColor: escuro ? '#0C120B' : '#1F2B1A',
    borderColor: escuro ? 'rgba(226, 234, 214, 0.2)' : 'transparent',
    borderWidth: escuro ? 1 : 0,
    titleColor: '#FCFBF7',
    bodyColor: '#E2EAD6',
    padding: 10,
    cornerRadius: 10,
    displayColors: false,
  };

  let config = null;

  if (modo === 'clima') {
    const corTemp = escuro ? '#F09356' : '#C2591A';
    const tempsValidas = temp.filter((v) => typeof v === 'number' && Number.isFinite(v));
    const minT = tempsValidas.length ? Math.floor(Math.min(...tempsValidas) - 2) : 20;
    const maxT = tempsValidas.length ? Math.ceil(Math.max(...tempsValidas) + 2) : 34;

    config = {
      type: 'bar',
      _modo: 'clima',
      data: {
        labels: rotulos,
        datasets: [
          {
            type: 'bar',
            label: 'Casos',
            data: casos,
            yAxisID: 'y',
            backgroundColor: barraNeutra,
            hoverBackgroundColor: escuro ? 'rgba(179, 193, 171, 0.42)' : 'rgba(75, 100, 57, 0.36)',
            borderRadius: { topLeft: 6, topRight: 6 },
            borderSkipped: 'bottom',
            barPercentage: semanas.length > 10 ? 0.72 : 0.56,
            order: 2,
          },
          {
            type: 'line',
            label: 'Temperatura (°C)',
            data: temp,
            yAxisID: 'yClima',
            borderColor: corTemp,
            backgroundColor: corTemp,
            borderWidth: 2.5,
            pointRadius: semanas.length > 12 ? 2.5 : 3.5,
            pointHoverRadius: 5,
            tension: 0.32,
            spanGaps: true,
            order: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 8 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            ...tooltipBase,
            callbacks: {
              title: (itens) => {
                const i = itens[0].dataIndex;
                return formatarDataCompleta(semanas[i], i === semanas.length - 1);
              },
              label: (item) => {
                if (item.datasetIndex === 0) {
                  const v = item.parsed.y;
                  return v + (v === 1 ? ' caso registrado' : ' casos registrados');
                }
                const t = item.parsed.y;
                if (t === null || t === undefined) return 'Temperatura indisponível';
                return 'Temperatura média: ' + t.toFixed(1).replace('.', ',') + ' °C';
              },
              afterBody: (itens) => {
                const i = itens[0].dataIndex;
                const u = umid[i];
                if (typeof u === 'number' && Number.isFinite(u)) {
                  return 'Umidade média: ' + Math.round(u) + '%';
                }
                return '';
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: true, color: baseCor },
            ticks: { color: tickCor, font: { size: 11, weight: '500' }, maxRotation: 0, autoSkip: true, autoSkipPadding: 8 },
          },
          y: {
            position: 'left',
            beginAtZero: true,
            grace: '12%',
            grid: { color: gridCor },
            border: { display: false },
            ticks: { color: tickCor, font: { size: 10.5 }, maxTicksLimit: 4 },
          },
          yClima: {
            position: 'right',
            min: minT,
            max: maxT,
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: corTemp,
              font: { size: 10.5, weight: '600' },
              maxTicksLimit: 4,
              callback: (v) => v + '°',
            },
          },
        },
      },
    };
  } else if (modo === 'rt') {
    const corLinha = escuro ? '#93C5FD' : '#2563EB';
    const corAlto = escuro ? '#F27A6E' : '#C44536';
    const corBaixo = escuro ? '#74C46B' : '#2F6427';
    const rtsValidos = rt.filter((v) => typeof v === 'number' && Number.isFinite(v));
    const maxRt = Math.max(1.6, ...(rtsValidos.length ? rtsValidos : [1.4]));

    config = {
      type: 'line',
      plugins: [pluginLinhaReferencia],
      data: {
        labels: rotulos,
        datasets: [
          {
            label: 'Ritmo (Rt)',
            data: rt,
            borderColor: corLinha,
            borderWidth: 2.5,
            tension: 0.28,
            spanGaps: true,
            pointRadius: semanas.length > 12 ? 3 : 4,
            pointHoverRadius: 6,
            pointBackgroundColor: rt.map((v) => (typeof v === 'number' && v >= 1 ? corAlto : corBaixo)),
            pointBorderColor: escuro ? '#1B251A' : '#FFFFFF',
            pointBorderWidth: 1.5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 10 } },
        plugins: {
          legend: { display: false },
          linhaReferencia: {
            ativo: true,
            valor: 1.0,
            rotulo: 'Limiar 1,0',
            cor: corAlto,
            faixas: true,
            corAcima: escuro ? 'rgba(242, 122, 110, 0.09)' : 'rgba(196, 69, 54, 0.07)',
            corAbaixo: escuro ? 'rgba(116, 196, 107, 0.07)' : 'rgba(47, 100, 39, 0.06)',
          },
          tooltip: {
            ...tooltipBase,
            callbacks: {
              title: (itens) => {
                const i = itens[0].dataIndex;
                return formatarDataCompleta(semanas[i], i === semanas.length - 1);
              },
              label: (item) => {
                const v = item.parsed.y;
                if (v === null || v === undefined) return 'Ritmo indisponível nesta semana';
                const status = v >= 1 ? 'acima de 1,0 (risco de acelerar)' : 'abaixo de 1,0 (desacelerando)';
                return 'Rt: ' + v.toFixed(2).replace('.', ',') + ' — ' + status;
              },
              afterLabel: (item) => {
                const c = casos[item.dataIndex];
                return c + (c === 1 ? ' caso na semana' : ' casos na semana');
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: true, color: baseCor },
            ticks: { color: tickCor, font: { size: 11, weight: '500' }, maxRotation: 0, autoSkip: true, autoSkipPadding: 8 },
          },
          y: {
            beginAtZero: true,
            suggestedMax: Number((maxRt * 1.1).toFixed(1)),
            grid: { color: gridCor },
            border: { display: false },
            ticks: {
              color: tickCor,
              font: { size: 10.5 },
              maxTicksLimit: 5,
              callback: (v) => Number(v).toFixed(1).replace('.', ','),
            },
          },
        },
      },
    };
  } else {
    // Modo padrão: Casos semanais coloridos pelo nível de alerta oficial de cada semana + linha de média
    const media = casos.length ? casos.reduce((s, x) => s + x, 0) / casos.length : 0;
    const fundo = casos.map((_, i) => {
      const nv = niveis[i] || 1;
      const base = paletaBarras[nv] || cor;
      return i === casos.length - 1 ? base : base + 'BF';
    });
    const bordas = casos.map((_, i) => (i === casos.length - 1 ? (escuro ? '#E2EAD6' : '#263320') : 'transparent'));
    const espessuraBorda = casos.map((_, i) => (i === casos.length - 1 ? 2 : 0));

    const rotuloMedia = 'Média ' + media.toFixed(1).replace('.', ',');
    const padDirMedia = media > 0 ? Math.max(76, Math.ceil(rotuloMedia.length * 6.5) + 16) : 4;

    config = {
      type: 'bar',
      plugins: [pluginLinhaReferencia, pluginValoresBarras],
      data: {
        labels: rotulos,
        datasets: [
          {
            label: 'Casos',
            data: casos,
            backgroundColor: fundo,
            hoverBackgroundColor: casos.map((_, i) => paletaBarras[niveis[i] || 1] || cor),
            borderColor: bordas,
            borderWidth: espessuraBorda,
            borderRadius: { topLeft: 7, topRight: 7, bottomLeft: 2, bottomRight: 2 },
            borderSkipped: 'bottom',
            barPercentage: semanas.length > 10 ? 0.72 : 0.58,
            categoryPercentage: 0.82,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: semanas.length > 10 ? 14 : 28, right: padDirMedia } },
        plugins: {
          legend: { display: false },
          valoresBarras: {
            ativo: true,
            corAtual: escuro ? '#FCFBF7' : '#1F2B1A',
          },
          linhaReferencia: {
            ativo: media > 0,
            valor: media,
            rotulo: rotuloMedia,
            etiquetaFora: true,
            cor: escuro ? 'rgba(226, 234, 214, 0.72)' : 'rgba(38, 51, 32, 0.58)',
            corTexto: escuro ? '#E2EAD6' : '#263320',
          },
          tooltip: {
            ...tooltipBase,
            callbacks: {
              title: (itens) => {
                const i = itens[0].dataIndex;
                return formatarDataCompleta(semanas[i], i === semanas.length - 1);
              },
              label: (item) => {
                const i = item.dataIndex;
                const v = item.parsed.y;
                const nv = niveis[i] || 1;
                return v + (v === 1 ? ' caso' : ' casos') + ' · ' + (NOMES_ALERTA[nv] || '');
              },
              afterLabel: (item) => {
                const i = item.dataIndex;
                const linhas = [];
                const inc = incidencia[i];
                if (typeof inc === 'number' && Number.isFinite(inc)) {
                  linhas.push('Incidência: ' + inc.toFixed(1).replace('.', ',') + ' / 100 mil hab.');
                }
                if (i > 0) {
                  const dif = casos[i] - casos[i - 1];
                  if (dif > 0) linhas.push('+' + dif + ' em relação à semana anterior');
                  else if (dif < 0) linhas.push(dif + ' em relação à semana anterior');
                  else linhas.push('Mesmo número da semana anterior');
                }
                return linhas;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: true, color: baseCor },
            ticks: { color: tickCor, font: { size: 11, weight: '500' }, maxRotation: 0, autoSkip: true, autoSkipPadding: 8 },
          },
          y: {
            display: semanas.length > 10,
            beginAtZero: true,
            grace: '18%',
            grid: { color: gridCor },
            border: { display: false },
            ticks: { color: tickCor, font: { size: 10.5 }, maxTicksLimit: 4 },
          },
        },
      },
    };
  }

  grafico = new Chart(canvas, config);
}

function redesenharGraficoTema(novaCor) {
  if (ultimosDadosGrafico) {
    desenharGrafico({
      ...ultimosDadosGrafico,
      cor: novaCor || ultimosDadosGrafico.cor,
    });
  }
}

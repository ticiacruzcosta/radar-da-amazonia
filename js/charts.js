// Gráfico limpo (só barras sem grade, destaque na última semana) + sparklines SVG + datas reais
let grafico = null;
let ultimosDadosGrafico = null;

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function dataDaSemanaEpi(se) {
  const m = String(se).match(/(\d+)\/(\d+)/);
  if (!m) return null;
  const sem = Number(m[1]);
  const ano = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  if (!sem || !ano) return null;
  const jan4 = new Date(Date.UTC(ano, 0, 4));
  const diaSem = jan4.getUTCDay(); // 0 = domingo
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

function desenharSparklines(casos, cor) {
  const elArea = document.getElementById('spark-area');
  const elBars = document.getElementById('spark-bars');
  if (!casos.length) return;

  const escuro = document.documentElement.dataset.tema === 'escuro';
  const barraNeutra = escuro ? '#314030' : '#DCE3D2';
  const sw = 88, sh = 44;
  const minV = Math.min(...casos);
  const maxV = Math.max(...casos);
  const span = maxV - minV || 1;

  if (elArea) {
    const pts = casos.map((v, i) => [
      4 + (casos.length > 1 ? (i / (casos.length - 1)) * (sw - 8) : (sw - 8) / 2),
      sh - ((v - minV) / span) * (sh - 14) - 6
    ]);
    let lineD = 'M ' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    for (let i = 0; i < pts.length - 1; i++) {
      const cx = (pts[i][0] + pts[i + 1][0]) / 2;
      lineD += ' C ' + cx.toFixed(1) + ' ' + pts[i][1].toFixed(1) + ', ' + cx.toFixed(1) + ' ' + pts[i + 1][1].toFixed(1) + ', ' + pts[i + 1][0].toFixed(1) + ' ' + pts[i + 1][1].toFixed(1);
    }
    const last = pts[pts.length - 1];
    const areaD = lineD + ' L ' + last[0].toFixed(1) + ' ' + sh + ' L ' + pts[0][0].toFixed(1) + ' ' + sh + ' Z';
    elArea.innerHTML =
      '<svg viewBox="0 0 ' + sw + ' ' + sh + '">' +
      '<defs><linearGradient id="spGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="' + cor + '" stop-opacity="0.34"/><stop offset="100%" stop-color="' + cor + '" stop-opacity="0.01"/></linearGradient></defs>' +
      '<path d="' + areaD + '" fill="url(#spGrad)"/>' +
      '<path d="' + lineD + '" fill="none" stroke="' + cor + '" stroke-width="2.2" stroke-linecap="round"/>' +
      '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="3.2" fill="' + cor + '"/>' +
      '</svg>';
  }

  if (elBars) {
    const step = sw / casos.length;
    const bw = Math.max(5, Math.min(8, step - 3));
    const pico = Math.max(...casos, 1);
    let idxPico = casos.indexOf(pico);
    let rects = '';
    casos.forEach((v, i) => {
      const h = Math.max(4, (v / pico) * (sh - 6));
      const x = (i * step + (step - bw) / 2).toFixed(1);
      const y = (sh - h).toFixed(1);
      rects += '<rect x="' + x + '" y="' + y + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3" fill="' + (i === idxPico ? cor : barraNeutra) + '"/>';
    });
    elBars.innerHTML = '<svg viewBox="0 0 ' + sw + ' ' + sh + '">' + rects + '</svg>';
  }
}

const pluginValoresBarras = {
  id: 'valoresBarras',
  afterDatasetsDraw(chart) {
    const meta = chart.getDatasetMeta(0);
    if (!meta || !meta.data) return;
    const escuro = document.documentElement.dataset.tema === 'escuro';
    const corAtual = chart.config._corAtual || (escuro ? '#74C46B' : '#2F6427');
    const { ctx } = chart;
    const total = meta.data.length;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    meta.data.forEach((barra, i) => {
      const val = chart.data.datasets[0].data[i];
      if (val === null || val === undefined) return;
      const ehUltima = i === total - 1;
      ctx.font = (ehUltima ? '800 12.5px ' : '600 11.5px ') + 'system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillStyle = ehUltima ? corAtual : (escuro ? '#B3C1AB' : '#5C6953');
      ctx.fillText(String(val), barra.x, barra.y - 7);
    });
    ctx.restore();
  }
};

function desenharGrafico(semanas, casos, cor) {
  ultimosDadosGrafico = { semanas, casos, cor };
  if (grafico) grafico.destroy();

  const escuro = document.documentElement.dataset.tema === 'escuro';
  const barraNeutra = escuro ? '#314030' : '#DCE3D2';
  const tickCor = escuro ? '#B3C1AB' : '#5C6953';
  const baseCor = escuro ? 'rgba(226, 234, 214, 0.16)' : 'rgba(38, 51, 32, 0.12)';
  const canvas = document.getElementById('grafico');
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 200);
  grad.addColorStop(0, cor);
  grad.addColorStop(1, cor + 'B8');

  const fundo = casos.map((_, i) => (i === casos.length - 1 ? grad : barraNeutra));
  const rotulos = semanas.map((s, i) => {
    const dt = formatarDataCurta(s);
    return i === semanas.length - 1 ? [dt, 'atual'] : dt;
  });

  desenharSparklines(casos, cor);

  const config = {
    type: 'bar',
    plugins: [pluginValoresBarras],
    _corAtual: cor,
    data: {
      labels: rotulos,
      datasets: [
        {
          label: 'Casos',
          data: casos,
          backgroundColor: fundo,
          hoverBackgroundColor: casos.map((_, i) => (i === casos.length - 1 ? cor : (escuro ? '#415540' : '#C6D2B8'))),
          borderRadius: { topLeft: 8, topRight: 8, bottomLeft: 2, bottomRight: 2 },
          borderSkipped: 'bottom',
          barPercentage: 0.58,
          categoryPercentage: 0.8,
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 22 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: escuro ? '#0C120B' : '#1F2B1A',
          borderColor: escuro ? 'rgba(226, 234, 214, 0.2)' : 'transparent',
          borderWidth: escuro ? 1 : 0,
          titleColor: '#FCFBF7',
          bodyColor: '#E2EAD6',
          padding: 10,
          cornerRadius: 10,
          displayColors: false,
          callbacks: {
            title: (itens) => {
              const i = itens[0].dataIndex;
              return formatarDataCompleta(semanas[i], i === semanas.length - 1);
            },
            label: (item) => {
              const v = item.parsed.y;
              return v + (v === 1 ? ' caso registrado' : ' casos registrados');
            },
            afterLabel: (item) => {
              const i = item.dataIndex;
              if (i === 0) return '';
              const dif = casos[i] - casos[i - 1];
              if (dif > 0) return '+' + dif + ' em relação à semana anterior';
              if (dif < 0) return dif + ' em relação à semana anterior';
              return 'Mesmo número da semana anterior';
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: true, color: baseCor },
          ticks: { color: tickCor, font: { size: 11, weight: '500' }, maxRotation: 0, autoSkip: true, autoSkipPadding: 6 }
        },
        y: {
          display: false,
          beginAtZero: true,
          grace: '14%',
        }
      }
    }
  };

  grafico = new Chart(canvas, config);
}

function redesenharGraficoTema(novaCor) {
  if (ultimosDadosGrafico) {
    desenharGrafico(
      ultimosDadosGrafico.semanas,
      ultimosDadosGrafico.casos,
      novaCor || ultimosDadosGrafico.cor
    );
  }
}

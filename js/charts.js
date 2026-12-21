// Gráfico: barras com valores diretos + linha de tendência + tooltip em linguagem simples (suporta tema escuro)
let grafico = null;
let ultimosDadosGrafico = null;

function formatarSemanaCurta(se, ehUltima) {
  const m = String(se).match(/(\d+)\/(\d+)/);
  if (!m) return ehUltima ? se + ' (atual)' : se;
  return ehUltima ? ['Sem. ' + m[1], '(atual)'] : 'Sem. ' + m[1];
}

function formatarSemanaCompleta(se, ehUltima) {
  const m = String(se).match(/(\d+)\/(\d+)/);
  if (!m) return ehUltima ? se + ' (mais recente)' : se;
  const ano = m[2].length === 2 ? '20' + m[2] : m[2];
  return 'Semana ' + m[1] + ' de ' + ano + (ehUltima ? ' (mais recente)' : '');
}

const pluginValoresBarras = {
  id: 'valoresBarras',
  afterDatasetsDraw(chart) {
    const meta = chart.getDatasetMeta(0);
    if (!meta || !meta.data) return;
    const escuro = document.documentElement.dataset.tema === 'escuro';
    const { ctx } = chart;
    const total = meta.data.length;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    meta.data.forEach((barra, i) => {
      const val = chart.data.datasets[0].data[i];
      if (val === null || val === undefined) return;
      const ehUltima = i === total - 1;
      ctx.font = (ehUltima ? '700 12px ' : '600 11px ') + 'system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillStyle = escuro
        ? (ehUltima ? '#EDF2E7' : '#B7C4AF')
        : (ehUltima ? '#263320' : '#53604A');
      ctx.fillText(String(val), barra.x, barra.y - 8);
    });
    ctx.restore();
  }
};

function desenharGrafico(semanas, casos, cor) {
  ultimosDadosGrafico = { semanas, casos, cor };
  if (grafico) grafico.destroy();
  const escuro = document.documentElement.dataset.tema === 'escuro';
  const barraBase = escuro ? '#3F5436' : '#C8D6AE';
  const barraAtual = escuro ? '#78A65E' : '#4B6439';
  const linhaCor = escuro ? '#9ED182' : '#3A502C';
  const bordaAtual = escuro ? '#DCE8D1' : '#263320';
  const pontoBorda = escuro ? '#1B251A' : '#FCFBF7';
  const tickCor = escuro ? '#B7C4AF' : '#53604A';
  const gridCor = escuro ? 'rgba(226, 234, 214, 0.12)' : 'rgba(38, 51, 32, 0.08)';

  const fundo = casos.map((_, i) => (i === casos.length - 1 ? barraAtual : barraBase));
  const bordas = casos.map((_, i) => (i === casos.length - 1 ? bordaAtual : 'transparent'));
  const rotulos = semanas.map((s, i) => formatarSemanaCurta(s, i === semanas.length - 1));

  grafico = new Chart(document.getElementById('grafico'), {
    plugins: [pluginValoresBarras],
    data: {
      labels: rotulos,
      datasets: [
        {
          type: 'bar',
          label: 'Casos',
          data: casos,
          backgroundColor: fundo,
          borderColor: bordas,
          borderWidth: 1.5,
          borderRadius: { topLeft: 8, topRight: 8, bottomLeft: 2, bottomRight: 2 },
          barPercentage: 0.62,
          categoryPercentage: 0.78,
        },
        {
          type: 'line',
          label: 'Tendência',
          data: casos,
          borderColor: linhaCor,
          borderWidth: 2,
          tension: 0.4,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: linhaCor,
          pointBorderColor: pontoBorda,
          pointBorderWidth: 2,
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 18 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: escuro ? '#0E150D' : '#263320',
          borderColor: escuro ? 'rgba(226, 234, 214, 0.22)' : 'transparent',
          borderWidth: escuro ? 1 : 0,
          titleColor: '#FCFBF7',
          bodyColor: '#E2EAD6',
          padding: 10,
          cornerRadius: 10,
          displayColors: false,
          filter: (item) => item.datasetIndex === 0,
          callbacks: {
            title: (itens) => {
              const i = itens[0].dataIndex;
              return formatarSemanaCompleta(semanas[i], i === semanas.length - 1);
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
          border: { display: false },
          ticks: { color: tickCor, font: { size: 11, weight: '500' }, maxRotation: 0, autoSkip: true, autoSkipPadding: 6 }
        },
        y: {
          beginAtZero: true,
          grace: '15%',
          border: { display: false },
          grid: { color: gridCor },
          ticks: { color: tickCor, font: { size: 11 }, maxTicksLimit: 5, precision: 0 }
        }
      }
    }
  });
}

function redesenharGraficoTema() {
  if (ultimosDadosGrafico) {
    desenharGrafico(ultimosDadosGrafico.semanas, ultimosDadosGrafico.casos, ultimosDadosGrafico.cor);
  }
}

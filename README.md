# Radar da Amazônia

Painel web informativo e acessível para acompanhar a situação da **dengue** nos **808 municípios dos 9 estados da Amazônia Legal** (AC, AM, AP, MA, MT, PA, RO, RR e TO), com orientações práticas, triagem educativa (**Dengue × Malária**), guia de malária, leitura em áudio e **modo offline**.

**Feito em Rondônia, para a Amazônia.**

> **Acesso online:** https://ticiacruzcosta.github.io/radar-da-amazonia/

---

## Problema

- Na Amazônia Legal, os dados epidemiológicos oficiais de dengue existem em bases públicas (como InfoDengue e IBGE), mas costumam estar dispersos ou em formatos técnicos difíceis de interpretar no dia a dia.
- Na região amazônica, **dengue e malária** podem começar com sintomas parecidos (como febre e dor no corpo), exigindo orientação clara sobre diferenças, sinais de alarme e quando procurar o SUS.
- Em muitas localidades da região, o acesso à internet é instável, dificultando consultar informações de saúde quando a pessoa mais precisa.

---

## Solução

O **Radar da Amazônia** transforma dados públicos oficiais do **InfoDengue** e do **IBGE** em um painel web leve, gratuito e em linguagem simples, pré-processado em arquivos JSON estáticos para funcionar mesmo sem internet (PWA com Service Worker) e acessível por teclado, ajuste de fonte, tema escuro e leitura em voz alta.

---

## Funcionalidades

### 1. Mapa e Painel epidemiológico (aba `Painel`)
- **Mapa interativo da Amazônia Legal (SVG 100% offline):** clique em qualquer um dos 9 estados (`AC`, `AM`, `AP`, `MA`, `MT`, `PA`, `RO`, `RR`, `TO`) e alterne entre 3 camadas: **Alerta**, **Tendência** e **Clima (°C)**.
- **Termômetro regional:** barra com a distribuição dos municípios monitorados por nível de alerta oficial (verde, amarelo, laranja e vermelho).
- **Busca por município e visão estadual:** selecione qualquer um dos 808 municípios ou clique em **Ver estado inteiro** para ver o consolidado estadual.
- **Gráfico semanal configurável (`8 sem.` ou `20 sem.`):**
  - **Casos:** barras coloridas pelo nível de alerta oficial de cada semana, números sobre as barras (em 8 sem.), linha tracejada com a média do período e legenda das cores.
  - **Clima × Casos:** casos semanais combinados com temperatura média (°C) e umidade no tooltip.
  - **Ritmo (Rt):** evolução do ritmo de transmissão com limiar `1,0` destacado.
- **Comparação entre cidades do estado:** ranking das 6 cidades com maior volume, alternável entre **Casos** e **Incidência (`/ 100 mil` hab.)**.
- **Orientações e emergência:** ações recomendadas conforme o nível de alerta (1 a 4), lista de sinais de alarme e links diretos para **SAMU (`192`)** e **Disque Saúde (`136`)**.
- **Ações rápidas:** leitura em áudio do resumo (`pt-BR`), compartilhamento no **WhatsApp**, geração e download de **imagem PNG do alerta** e atalho para **UBS / UPA próxima** no Google Maps.

### 2. Triagem, Prevenção, Guia e Quiz
- **Triagem educativa (aba `Sintomas`):** 5 perguntas rápidas (Dengue × Malária) com barra de progresso, leitura em áudio da orientação e quadro comparativo entre as duas doenças.
- **Checklist semanal (aba `Prevenção`):** lista de 6 verificações ("10 minutos por semana contra a dengue") com progresso e data da última vistoria salvos localmente no aparelho.
- **Guia rápido (aba `Guia`):** resumo de Dengue e Malária na Amazônia com botão **Ouvir guia** e informações sobre exames gratuitos no SUS (teste rápido e gota espessa).
- **Quiz e FAQ (aba `Perguntas`):** jogo interativo **"Mito ou verdade?"** (4 perguntas com placar) e perguntas frequentes.

### 3. Acessibilidade, Tema e Modo Offline
- Navegação por abas acessíveis (`role="tablist"`/`tabpanel`), atalho *Pular para o conteúdo principal*, regiões `aria-live`, controles de tamanho de texto (`A-`, `A`, `A+`) e **tema claro / escuro** salvo no `localStorage`.
- **PWA e funcionamento offline:** Service Worker (`sw.js`) + `manifest.json` permitem instalar no celular e abrir o site mesmo sem conexão após o primeiro acesso.

---

## Tecnologias

- **Front-end:** HTML5, CSS3, JavaScript puro (sem frameworks), [Chart.js](https://www.chartjs.org/) (`js/chart.umd.js` empacotado localmente), SVG, Canvas API (geração do card PNG) e Web Speech API (`speechSynthesis`).
- **Offline / PWA:** Service Worker (`sw.js`), Web App Manifest (`manifest.json`) e `localStorage`.
- **Coleta de dados:** Python 3 (`scripts/baixar_dados.py`) com a biblioteca `requests`.
- **Automação:** GitHub Actions (`.github/workflows/atualizar-dados.yml`) rodando toda segunda-feira às `08:00 UTC` (`04:00` em Rondônia) ou sob demanda (`workflow_dispatch`).

---

## Como rodar localmente

### 1. Abrir o painel no navegador
A partir da raiz do repositório, inicie um servidor HTTP local (necessário para carregar os arquivos JSON e o Service Worker):

```bash
python -m http.server 8000
```

Depois acesse `http://localhost:8000` no navegador.

### 2. Atualizar os dados (opcional)
Os dados mais recentes já ficam salvos em `data/`. Para baixar novamente direto das APIs oficiais do IBGE e do InfoDengue:

```bash
pip install requests
python scripts/baixar_dados.py           # atualiza todos os 9 estados (808 municípios)
python scripts/baixar_dados.py --uf RO   # atualiza apenas um estado específico
```

---

## Estrutura de pastas

```text
radar-da-amazonia/
├── .github/
│   └── workflows/
│       └── atualizar-dados.yml   # Atualização automática semanal via GitHub Actions
├── css/
│   └── style.css                 # Estilos responsivos, acessibilidade e tema claro/escuro
├── data/
│   ├── estados.json              # Metadados dos 9 estados e data da última atualização
│   ├── orientacoes.json          # Orientações por nível de alerta (1 a 4) e sinais de alarme
│   └── estados/                  # Séries semanais por município (AC, AM, AP, MA, MT, PA, RO, RR, TO)
├── icons/
│   └── icon.svg                  # Ícone do aplicativo e favicon
├── img/
│   └── gabi.png                  # Mascote Gabi (onça-pintada)
├── js/
│   ├── app.js                    # Lógica do painel, mapa, triagem, checklist, quiz, áudio e PNG
│   ├── charts.js                 # Gráficos (Casos, Clima × Casos e Ritmo Rt)
│   └── chart.umd.js              # Biblioteca Chart.js local (sem dependência de CDN)
├── scripts/
│   └── baixar_dados.py           # Coleta de dados do IBGE e InfoDengue
├── index.html                    # Aplicação principal (5 abas)
├── manifest.json                 # Configuração de PWA
├── sw.js                         # Service Worker para funcionamento offline
└── README.md
```

---

## Fonte dos dados

- **InfoDengue (`https://info.dengue.mat.br/api/alertcity`):** casos semanais de dengue, nível de alerta oficial (1 a 4), temperatura média, umidade, ritmo de transmissão (`Rt`) e incidência.
- **IBGE — API de Localidades (`servicodados.ibge.gov.br/api/v1/localidades`):** relação oficial dos municípios dos 9 estados da Amazônia Legal.
- **IBGE — API de Agregados (`servicodados.ibge.gov.br/api/v3/agregados/4714/periodos/-1/variaveis/93`):** população municipal usada para o cálculo de incidência por 100 mil habitantes.
- **Orientações gerais de saúde:** baseadas em materiais públicos do Ministério da Saúde, SUS e AGEVISA-RO.

---

## Decisões técnicas

- **Arquitetura 100% estática (sem backend próprio em produção):** os dados são baixados semanalmente pelo GitHub Actions e salvos em `data/estados/<UF>.json`. Isso reduz custo a zero, permite hospedagem simples no GitHub Pages e viabiliza o uso offline.
- **Zero dependência de CDN externo:** a biblioteca `chart.umd.js`, os ícones SVG e o mapa da Amazônia Legal estão todos no próprio repositório para garantir carregamento offline.
- **Estratégia híbrida no Service Worker (`sw.js`):** *cache-first* para arquivos pesados/estáticos (`/img/`, `/icons/`, `chart.umd.js`) e *network-first* com fallback para cache nos arquivos HTML, CSS, JS e JSON.
- **Segurança no cliente e na coleta:** manipulação do DOM com `textContent`/`createElement` (evitando `innerHTML` com dados dinâmicos); no script Python, validação estrita de HTTPS e domínios permitidos (`DOMINIOS_PERMITIDOS`), *timeouts* explícitos, limite de `10 MB` por resposta e concorrência controlada (`ThreadPoolExecutor` com `MAX_WORKERS = 6`).

---

## Limitações conhecidas

- **Atualização semanal (não em tempo real):** os dados refletem a última coleta semanal do InfoDengue e podem ter defasagem natural de notificação epidemiológica.
- **Séries numéricas apenas para dengue:** o conteúdo de **malária** no aplicativo é educativo (triagem, guia e quiz); o painel estatístico exibe séries históricas de dengue.
- **Dependência de voz do sistema para áudio:** a leitura em voz alta usa a `speechSynthesis` do navegador, cuja qualidade e disponibilidade em `pt-BR` variam conforme o dispositivo.
- **Atalhos externos exigem internet:** abrir a busca de UBS/UPA no Google Maps ou compartilhar no WhatsApp requer conexão ativa.
- **Ícone PWA apenas em SVG:** o `manifest.json` declara somente `icons/icon.svg` (sem PNGs `192×192` e `512×512` para dispositivos mais antigos).

---

## Próximos passos

- Adicionar ícones PNG (`192×192` e `512×512`) ao `manifest.json` para ampliar a compatibilidade de instalação PWA em iOS e Android mais antigos.
- Integrar séries epidemiológicas oficiais de malária ao painel conforme disponibilidade de APIs públicas abertas.
- Adicionar um arquivo `LICENSE` ao repositório para formalizar os termos de uso do código aberto.

---

## Aviso de privacidade e saúde

- **Saúde:** este projeto tem caráter **exclusivamente informativo e educativo** e **não substitui consulta médica, diagnóstico ou exame laboratorial**. Em caso de sintomas ou sinais de alarme, procure uma UBS/UPA ou ligue **192 (SAMU)** / **136 (Disque Saúde)**.
- **Privacidade:** o aplicativo **não coleta, não solicita e não envia dados pessoais** para nenhum servidor externo. Preferências de interface (tema, tamanho de fonte, último local visualizado e marcações do checklist) ficam armazenadas **somente no `localStorage` do próprio aparelho**.

---

## Autoria

- **Letícia Cruz Costa** — 1º Hackathon Tech Girls
- **Repositório:** https://github.com/ticiacruzcosta/radar-da-amazonia
- **Licença:** código aberto (arquivo `LICENSE` a definir)

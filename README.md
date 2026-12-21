# Radar da Amazônia

Painel web que transforma dados públicos de dengue em informação simples para moradores dos **9 estados da Amazônia Legal**, com orientações práticas, guia de malária e **modo offline** para quem tem internet instável.

**Feito em Rondônia, para a Amazônia.**

> Este projeto é informativo e **não substitui um profissional de saúde**. Não pede nem guarda dados pessoais de ninguém.

## O que está no painel
O painel cobre os **9 estados da Amazônia Legal** (AC, AM, AP, MA, MT, PA, RO, RR e TO) e **todos os seus municípios** com dados oficiais disponíveis no InfoDengue e IBGE, além da opção **Ver estado inteiro** para o total consolidado de cada estado.

## Funcionalidades
- Navegação por **abas reais de aplicativo** (`Painel`, `Sintomas`, `Prevenção`, `Guia` e `Perguntas`) com acessibilidade completa por teclado
- **Mapa interativo da Amazônia Legal (SVG clicável)** com os 9 estados coloridos dinamicamente pelo maior nível de alerta atual (100% offline)
- Escolha de estado e busca de município da Amazônia Legal, com gráfico semanal de casos e visão **Estado inteiro**
- Resumo automático em uma frase (subindo, estável ou caindo) e nível de alerta (1 a 4)
- **Leitura em áudio (`pt-BR`)** do resumo e das orientações (funciona até offline)
- **Compartilhamento no WhatsApp**, download de **imagem pronta do alerta** (PNG) e atalho para **UBS / UPA mais próxima**
- **Triagem educativa interativa** (Dengue × Malária) 100% anônima e offline
- **Checklist semanal "10 Minutos Contra a Dengue"** salvo no aparelho + **Quiz interativo "Mito ou verdade?"**
- **Atualização automática semanal** via GitHub Actions direto das APIs oficiais do InfoDengue e IBGE
- Funciona sem internet (service worker) e pode ser instalado no celular como aplicativo

## Tecnologias
HTML, CSS, JavaScript, Chart.js, Python (`requests`), Service Worker e Web App Manifest.

## Como rodar
1. Para atualizar os dados em `data/estados.json` e `data/estados/<UF>.json`:
   ```bash
   pip install requests
   python scripts/baixar_dados.py
   ```
2. Sirva a pasta com HTTPS na hospedagem, ou localmente:
   ```bash
   python -m http.server 8000
   ```
   Depois abra `http://localhost:8000` no navegador.

## Fontes oficiais
[InfoDengue](https://info.dengue.mat.br), Ministério da Saúde, SUS e AGEVISA-RO.

## Autora
Letícia Cruz Costa – 1º Hackathon Tech Girls

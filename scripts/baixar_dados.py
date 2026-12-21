"""
Baixa dados de dengue da API pública do InfoDengue para os 9 estados da
Amazônia Legal e gera:
  - data/estados.json          (metadados dos 9 estados)
  - data/estados/<UF>.json     (municípios e séries semanais de cada estado)

Nesta etapa inicial, seleciona a capital + os 4 municípios mais populosos
de cada estado usando a população oficial do Censo 2022 (API do IBGE).
No caso do Maranhão (MA), baixa somente a capital por enquanto.

Uso:
    pip install requests
    python scripts/baixar_dados.py           # baixa todos os 9 estados
    python scripts/baixar_dados.py --uf RO   # baixa apenas um estado específico

Fontes oficiais:
    - Localidades (IBGE): https://servicodados.ibge.gov.br/api/docs/localidades
    - População Censo 2022 (IBGE / Agregado 4714, variável 93):
      https://servicodados.ibge.gov.br/api/docs/agregados
    - Dados epidemiológicos (InfoDengue): https://info.dengue.mat.br/services/api
"""
import argparse
from datetime import date
import json
import math
import os
from pathlib import Path
import re
import tempfile
import time
from urllib.parse import urlparse

import requests

URL_IBGE_ESTADO = "https://servicodados.ibge.gov.br/api/v1/localidades/estados/{uf}"
URL_IBGE_MUNICIPIOS = "https://servicodados.ibge.gov.br/api/v1/localidades/estados/{uf}/municipios"
URL_IBGE_POPULACAO = "https://servicodados.ibge.gov.br/api/v3/agregados/4714/periodos/-1/variaveis/93"
URL_INFODENGUE = "https://info.dengue.mat.br/api/alertcity"

DOMINIOS_PERMITIDOS = {"servicodados.ibge.gov.br", "info.dengue.mat.br"}

SEMANAS = 20                     # quantas semanas recentes guardar por município
OUTROS_MAIS_POPULOSOS = 4        # além da capital, quantos municípios mais populosos incluir
TIMEOUT_CONEXAO = 10             # segundos máximos para abrir conexão
TIMEOUT_LEITURA = 30             # segundos máximos para ler a resposta
TIMEOUT = (TIMEOUT_CONEXAO, TIMEOUT_LEITURA)
MAX_BYTES_RESPOSTA = 10 * 1024 * 1024  # limite de 10 MB por resposta HTTP
PAUSA_SEGUNDOS = 1.0             # pausa base entre requisições para respeitar as APIs
MAX_NOVAS_TENTATIVAS = 2         # até 2 novas tentativas (3 tentativas no total)

PADRAO_SE = re.compile(r"^\d{6}$")
PADRAO_SEMANA_FORMATADA = re.compile(r"^SE \d{2}/\d{2}$")

# 9 estados da Amazônia Legal (ordenados alfabeticamente por nome)
ESTADOS_BASE = [
    {"sigla": "AC", "nome": "Acre", "capital": "Rio Branco", "codigo_ibge": 12},
    {"sigla": "AP", "nome": "Amapá", "capital": "Macapá", "codigo_ibge": 16},
    {"sigla": "AM", "nome": "Amazonas", "capital": "Manaus", "codigo_ibge": 13},
    {"sigla": "MA", "nome": "Maranhão", "capital": "São Luís", "codigo_ibge": 21},
    {"sigla": "MT", "nome": "Mato Grosso", "capital": "Cuiabá", "codigo_ibge": 51},
    {"sigla": "PA", "nome": "Pará", "capital": "Belém", "codigo_ibge": 15},
    {"sigla": "RO", "nome": "Rondônia", "capital": "Porto Velho", "codigo_ibge": 11},
    {"sigla": "RR", "nome": "Roraima", "capital": "Boa Vista", "codigo_ibge": 14},
    {"sigla": "TO", "nome": "Tocantins", "capital": "Palmas", "codigo_ibge": 17},
]
UFS_VALIDAS = {e["sigla"] for e in ESTADOS_BASE}


def validar_url_segura(url):
    """Garante que toda requisição use HTTPS e apenas domínios oficiais esperados."""
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in DOMINIOS_PERMITIDOS:
        raise ValueError(f"URL não permitida: {url}")


def requisitar_json(sessao, url, params=None):
    """
    Faz GET com timeout explícito (conexão e leitura), limite de tamanho da
    resposta e retentativas apenas para erros transitórios.
    """
    validar_url_segura(url)
    ultimo_erro = None

    for tentativa in range(MAX_NOVAS_TENTATIVAS + 1):
        try:
            with sessao.get(url, params=params, timeout=TIMEOUT, stream=True) as r:
                # Erros 4xx (exceto 429) são permanentes: não faz sentido repetir
                if 400 <= r.status_code < 500 and r.status_code != 429:
                    r.raise_for_status()
                r.raise_for_status()

                pedacos = []
                total = 0
                for pedaco in r.iter_content(chunk_size=65536):
                    if not pedaco:
                        continue
                    total += len(pedaco)
                    if total > MAX_BYTES_RESPOSTA:
                        raise ValueError(
                            f"Resposta excedeu o limite seguro de {MAX_BYTES_RESPOSTA} bytes."
                        )
                    pedacos.append(pedaco)

                conteudo = b"".join(pedacos).decode(r.encoding or "utf-8")
                return json.loads(conteudo)

        except requests.HTTPError as erro:
            status = erro.response.status_code if erro.response is not None else None
            if status is not None and 400 <= status < 500 and status != 429:
                raise
            ultimo_erro = erro
        except (requests.RequestException, UnicodeDecodeError, json.JSONDecodeError, ValueError) as erro:
            ultimo_erro = erro

        if tentativa < MAX_NOVAS_TENTATIVAS:
            time.sleep(PAUSA_SEGUNDOS * (tentativa + 1))

    raise ultimo_erro


def confirmar_estado_ibge(sessao, info):
    """Confirma sigla, nome e código IBGE do estado na API oficial do IBGE."""
    dado = requisitar_json(sessao, URL_IBGE_ESTADO.format(uf=info["sigla"]))
    if not isinstance(dado, dict):
        raise ValueError("Resposta inesperada do IBGE para estado (esperado objeto JSON).")

    sigla = str(dado.get("sigla") or "").strip().upper()
    nome = str(dado.get("nome") or "").strip()
    codigo_raw = dado.get("id")
    if sigla != info["sigla"] or not nome or not str(codigo_raw).isdigit():
        raise ValueError(f"Dados inválidos retornados pelo IBGE para {info['sigla']}.")

    return {
        "sigla": sigla,
        "nome": nome,
        "capital": info["capital"],
        "codigo_ibge": int(codigo_raw),
    }


def listar_municipios_ibge(sessao, uf):
    """Retorna {codigo_ibge: nome} de todos os municípios do estado (API Localidades)."""
    itens = requisitar_json(
        sessao,
        URL_IBGE_MUNICIPIOS.format(uf=uf),
        params={"orderBy": "nome"},
    )
    if not isinstance(itens, list) or not itens:
        raise ValueError(f"Lista de municípios inválida ou vazia no IBGE para {uf}.")

    municipios = {}
    for item in itens:
        if not isinstance(item, dict):
            continue
        codigo_raw = item.get("id")
        nome = str(item.get("nome") or "").strip()
        if str(codigo_raw).isdigit() and nome:
            municipios[int(codigo_raw)] = nome

    if not municipios:
        raise ValueError(f"Nenhum município válido encontrado no IBGE para {uf}.")
    return municipios


def buscar_populacao_ibge(sessao, codigo_uf):
    """Retorna {codigo_ibge: populacao} pelo Censo 2022 (IBGE Agregado 4714)."""
    dados = requisitar_json(
        sessao,
        URL_IBGE_POPULACAO,
        params={"localidades": f"N6[N3[{codigo_uf}]]"},
    )
    if not isinstance(dados, list) or not dados:
        raise ValueError("Resposta vazia do IBGE para população.")

    resultados = dados[0].get("resultados") if isinstance(dados[0], dict) else None
    if not isinstance(resultados, list) or not resultados:
        raise ValueError("Campo 'resultados' ausente na resposta de população do IBGE.")

    series = resultados[0].get("series") if isinstance(resultados[0], dict) else None
    if not isinstance(series, list) or not series:
        raise ValueError("Campo 'series' ausente na resposta de população do IBGE.")

    populacao = {}
    for item in series:
        if not isinstance(item, dict):
            continue
        loc = item.get("localidade")
        serie = item.get("serie")
        if not isinstance(loc, dict) or not isinstance(serie, dict) or not serie:
            continue
        codigo_raw = loc.get("id")
        if not str(codigo_raw).isdigit():
            continue
        valor = next(iter(serie.values()))
        populacao[int(codigo_raw)] = int(valor) if str(valor).isdigit() else 0

    return populacao


def selecionar_municipios(sessao, estado):
    """
    Seleciona os municípios do estado que serão consultados no InfoDengue:
    - Para o Maranhão (MA): somente a capital por enquanto.
    - Para os demais estados: capital + 4 outros municípios mais populosos (IBGE).
    """
    uf = estado["sigla"]
    capital = estado["capital"]
    municipios_ibge = listar_municipios_ibge(sessao, uf)

    # Encontra o código IBGE oficial da capital na lista do IBGE
    codigo_capital = next(
        (cod for cod, nome in municipios_ibge.items() if nome.lower() == capital.lower()),
        None,
    )

    time.sleep(PAUSA_SEGUNDOS)
    populacao = buscar_populacao_ibge(sessao, estado["codigo_ibge"])

    # ATENÇÃO (Maranhão): apenas parte dos municípios do Maranhão pertence à
    # Amazônia Legal (a oeste do meridiano 44° W). A lista oficial de municípios
    # maranhenses da Amazônia Legal precisa ser confirmada no IBGE antes de
    # incluir o interior do estado. Por isso, usamos somente a capital por enquanto.
    if uf == "MA":
        if codigo_capital is None:
            raise ValueError(f"Capital '{capital}' não encontrada na lista do IBGE para MA.")
        return [(municipios_ibge[codigo_capital], codigo_capital, populacao.get(codigo_capital, 0))]

    selecionados = []
    if codigo_capital is not None:
        selecionados.append((municipios_ibge[codigo_capital], codigo_capital, populacao.get(codigo_capital, 0)))

    # Ordena os demais municípios (sem repetir a capital) por população decrescente
    demais = [
        (nome, cod, populacao.get(cod, 0))
        for cod, nome in municipios_ibge.items()
        if cod != codigo_capital
    ]
    demais.sort(key=lambda trio: trio[2], reverse=True)
    selecionados.extend(demais[:OUTROS_MAIS_POPULOSOS])
    return selecionados


def converter_casos(valor):
    """Converte número de casos com segurança para inteiro >= 0."""
    if valor is None or isinstance(valor, bool):
        return 0
    try:
        num = float(valor)
    except (TypeError, ValueError):
        return 0
    if not math.isfinite(num) or num < 0:
        return 0
    return round(num)


def converter_nivel(valor):
    """Converte nível de alerta do InfoDengue para inteiro no intervalo 1..4."""
    if valor is None or isinstance(valor, bool):
        return 1
    try:
        num = int(valor)
    except (TypeError, ValueError):
        return 1
    return num if 1 <= num <= 4 else 1


def converter_decimal(valor, casas=1, minimo=None, maximo=None):
    """Converte número decimal opcional (temperatura, umidade, Rt, incidência) ou retorna None."""
    if valor is None or isinstance(valor, bool):
        return None
    try:
        num = float(valor)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    if minimo is not None and num < minimo:
        return None
    if maximo is not None and num > maximo:
        return None
    return round(num, casas)


def validar_lista_opcional(dado, campo, tamanho):
    """Valida listas numéricas opcionais (permite None em semanas sem medição)."""
    lista = dado.get(campo)
    if lista is None:
        return
    if not isinstance(lista, list) or len(lista) != tamanho:
        raise ValueError(f"Lista opcional '{campo}' deve ter tamanho {tamanho}.")
    for v in lista:
        if v is None:
            continue
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
            raise ValueError(f"Valor inválido em '{campo}': {v!r}")


def validar_serie_municipio(dado):
    """Valida a estrutura e os tipos da série semanal antes de aceitar o município."""
    if not isinstance(dado, dict):
        raise ValueError("Série do município deve ser um objeto JSON.")

    semanas = dado.get("semanas")
    casos = dado.get("casos")
    nivel = dado.get("nivel")

    if not (isinstance(semanas, list) and isinstance(casos, list) and isinstance(nivel, list)):
        raise ValueError("Campos 'semanas', 'casos' e 'nivel' devem ser listas.")
    if not semanas or not (len(semanas) == len(casos) == len(nivel)):
        raise ValueError("Listas 'semanas', 'casos' e 'nivel' estão vazias ou com tamanhos diferentes.")

    for s, c, n in zip(semanas, casos, nivel):
        if not isinstance(s, str) or not PADRAO_SEMANA_FORMATADA.match(s):
            raise ValueError(f"Formato de semana inválido: {s!r}")
        if not isinstance(c, int) or isinstance(c, bool) or c < 0:
            raise ValueError(f"Valor de casos inválido: {c!r}")
        if not isinstance(n, int) or isinstance(n, bool) or not (1 <= n <= 4):
            raise ValueError(f"Nível de alerta inválido: {n!r}")

    pop = dado.get("populacao")
    if pop is not None and (not isinstance(pop, int) or isinstance(pop, bool) or pop < 0):
        raise ValueError(f"População inválida: {pop!r}")

    for campo in ("incidencia", "rt", "temp", "umid"):
        validar_lista_opcional(dado, campo, len(semanas))


def validar_saida_estado(saida):
    """Valida o JSON completo de um estado antes de salvar em disco."""
    if not isinstance(saida, dict):
        raise ValueError("Payload do estado deve ser um objeto JSON.")
    if saida.get("sigla") not in UFS_VALIDAS:
        raise ValueError(f"Sigla de estado inválida: {saida.get('sigla')!r}")
    if not isinstance(saida.get("nome"), str) or not saida["nome"].strip():
        raise ValueError("Nome do estado ausente ou inválido.")
    if not isinstance(saida.get("capital"), str) or not saida["capital"].strip():
        raise ValueError("Capital ausente ou inválida.")
    codigo = saida.get("codigo_ibge")
    if not isinstance(codigo, int) or isinstance(codigo, bool) or codigo <= 0:
        raise ValueError(f"Código IBGE inválido: {codigo!r}")
    if not isinstance(saida.get("atualizado"), str) or not saida["atualizado"].strip():
        raise ValueError("Data de atualização ausente.")

    municipios = saida.get("municipios")
    if not isinstance(municipios, dict) or not municipios:
        raise ValueError("Objeto 'municipios' ausente ou vazio.")

    for nome, serie in municipios.items():
        if not isinstance(nome, str) or not nome.strip():
            raise ValueError("Nome de município inválido.")
        validar_serie_municipio(serie)


def validar_indice_estados(indice):
    """Valida o JSON do índice data/estados.json antes de salvar em disco."""
    if not isinstance(indice, dict):
        raise ValueError("Índice de estados deve ser um objeto JSON.")
    estados = indice.get("estados")
    if not isinstance(estados, list) or len(estados) != len(ESTADOS_BASE):
        raise ValueError("Lista 'estados' do índice está incompleta ou inválida.")
    siglas = set()
    for est in estados:
        if not isinstance(est, dict) or est.get("sigla") not in UFS_VALIDAS:
            raise ValueError(f"Estado inválido no índice: {est!r}")
        siglas.add(est["sigla"])
    if siglas != UFS_VALIDAS:
        raise ValueError("Índice não contém exatamente as 9 UFs da Amazônia Legal.")


def carregar_municipios_anteriores(arquivo_uf):
    """Lê os municípios já salvos (se o arquivo existir e for válido) como fallback."""
    if not arquivo_uf.exists():
        return {}
    try:
        dados = json.loads(arquivo_uf.read_text(encoding="utf-8"))
        validar_saida_estado(dados)
        return dados["municipios"]
    except (OSError, json.JSONDecodeError, ValueError):
        return {}


def salvar_json_atomico(destino, payload, indent=None):
    """
    Grava JSON em um arquivo temporário na mesma pasta e substitui o destino
    atomicamente (os.replace). Se falhar no meio, o arquivo antigo permanece intacto.
    """
    texto = json.dumps(
        payload,
        ensure_ascii=False,
        indent=indent,
        separators=None if indent is not None else (",", ":"),
        allow_nan=False,
    )
    destino.parent.mkdir(parents=True, exist_ok=True)
    fd, caminho_tmp = tempfile.mkstemp(
        prefix=f".{destino.stem}_",
        suffix=".tmp",
        dir=destino.parent,
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(texto)
            f.flush()
            os.fsync(f.fileno())
        os.replace(caminho_tmp, destino)
    except Exception:
        try:
            os.unlink(caminho_tmp)
        except OSError:
            pass
        raise


def baixar_dengue_municipio(sessao, geocode, ano, populacao_ibge=0):
    """Baixa e valida as últimas semanas de dengue, clima, Rt e incidência no InfoDengue."""
    params = {
        "geocode": geocode,
        "disease": "dengue",
        "format": "json",
        "ew_start": 1,
        "ew_end": 53,
        "ey_start": ano - 1,
        "ey_end": ano,
    }
    dados = requisitar_json(sessao, URL_INFODENGUE, params=params)
    if not dados:
        return None
    if not isinstance(dados, list):
        raise ValueError("Resposta inesperada do InfoDengue (esperada lista JSON).")

    linhas_validas = [
        x for x in dados
        if isinstance(x, dict) and PADRAO_SE.match(str(x.get("SE", "")))
    ]
    if not linhas_validas:
        return None

    linhas = sorted(linhas_validas, key=lambda x: int(x["SE"]))[-SEMANAS:]
    semanas = [f"SE {str(x['SE'])[4:]}/{str(x['SE'])[2:4]}" for x in linhas]
    casos = [converter_casos(x.get("casos_est") if x.get("casos_est") is not None else x.get("casos")) for x in linhas]
    nivel = [converter_nivel(x.get("nivel")) for x in linhas]
    incidencia = [converter_decimal(x.get("p_inc100k"), casas=1, minimo=0) for x in linhas]
    rt = [converter_decimal(x.get("Rt"), casas=2, minimo=0, maximo=20) for x in linhas]
    temp = [converter_decimal(x.get("tempmed"), casas=1, minimo=-10, maximo=55) for x in linhas]
    umid = [converter_decimal(x.get("umidmed"), casas=1, minimo=0, maximo=100) for x in linhas]

    pop = int(populacao_ibge) if isinstance(populacao_ibge, int) and populacao_ibge > 0 else 0
    if pop == 0:
        for x in reversed(linhas):
            p = converter_casos(x.get("pop"))
            if p > 0:
                pop = p
                break

    serie = {
        "semanas": semanas,
        "casos": casos,
        "nivel": nivel,
        "populacao": pop,
        "incidencia": incidencia,
        "rt": rt,
        "temp": temp,
        "umid": umid,
    }
    validar_serie_municipio(serie)
    return serie


def main():
    parser = argparse.ArgumentParser(
        description="Baixa dados do InfoDengue (capital + 4 mais populosos) por estado."
    )
    parser.add_argument("--uf", help="Sigla de um único estado para atualizar (ex.: RO).")
    args = parser.parse_args()

    alvo_uf = args.uf.strip().upper() if args.uf else None
    if alvo_uf and alvo_uf not in UFS_VALIDAS:
        siglas = ", ".join(e["sigla"] for e in ESTADOS_BASE)
        raise SystemExit(f"UF inválida: {args.uf}. Use uma de: {siglas}")

    hoje = date.today().strftime("%d/%m/%Y")
    ano = date.today().year
    pasta_data = Path(__file__).resolve().parent.parent / "data"
    pasta_estados = pasta_data / "estados"
    pasta_estados.mkdir(parents=True, exist_ok=True)

    sessao = requests.Session()
    sessao.headers.update({"User-Agent": "RadarDaAmazonia/1.0"})

    # Confirma os 9 estados na API do IBGE para montar data/estados.json
    estados_confirmados = []
    for info in ESTADOS_BASE:
        try:
            estados_confirmados.append(confirmar_estado_ibge(sessao, info))
        except (requests.RequestException, ValueError) as erro:
            print(f"[{info['sigla']}] Aviso: falha ao confirmar estado no IBGE ({erro}); usando cadastro base.")
            estados_confirmados.append(info)

    alvos = [e for e in estados_confirmados if not alvo_uf or e["sigla"] == alvo_uf]

    resumo_ok = []
    resumo_sem_dados = []
    resumo_falhas = []

    for estado in alvos:
        uf = estado["sigla"]
        arquivo_uf = pasta_estados / f"{uf}.json"
        print(f"\n[{uf}] {estado['nome']} — consultando IBGE...")
        try:
            lista = selecionar_municipios(sessao, estado)
        except (requests.RequestException, ValueError) as erro:
            msg = f"{estado['nome']} ({uf}) [IBGE]: {erro}"
            print("  Falhou:", msg)
            resumo_falhas.append(msg)
            continue

        print(f"[{uf}] Selecionados ({len(lista)}): {', '.join(nome for nome, _, _ in lista)}")
        anteriores = carregar_municipios_anteriores(arquivo_uf)
        municipios_uf = {}
        novos_ok_uf = 0

        for nome, codigo, pop_ibge in lista:
            time.sleep(PAUSA_SEGUNDOS)
            try:
                dado = baixar_dengue_municipio(sessao, codigo, ano, populacao_ibge=pop_ibge)
                if dado:
                    municipios_uf[nome] = dado
                    novos_ok_uf += 1
                    resumo_ok.append(f"{nome} ({uf})")
                    print(f"  OK: {nome} ({codigo})")
                else:
                    resumo_sem_dados.append(f"{nome} ({uf})")
                    print(f"  Sem dados no InfoDengue: {nome} ({codigo})")
                    if nome in anteriores:
                        municipios_uf[nome] = anteriores[nome]
                        print(f"    Mantido dado anterior de {nome}.")
            except (requests.RequestException, ValueError) as erro:
                msg = f"{nome} ({uf}) [{codigo}]: {erro}"
                resumo_falhas.append(msg)
                print(f"  Falhou: {msg}")
                if nome in anteriores:
                    municipios_uf[nome] = anteriores[nome]
                    print(f"    Mantido dado anterior de {nome}.")

        if novos_ok_uf == 0:
            print(f"[{uf}] Nenhum município atualizado. Arquivo anterior (se existir) foi mantido intacto.")
            continue

        saida_uf = {
            **estado,
            "atualizado": hoje,
            "fonte": "infodengue",
            "municipios": dict(sorted(municipios_uf.items())),
        }
        try:
            validar_saida_estado(saida_uf)
            salvar_json_atomico(arquivo_uf, saida_uf)
        except (OSError, ValueError) as erro:
            msg = f"{estado['nome']} ({uf}) [salvar]: {erro}"
            resumo_falhas.append(msg)
            print(f"  Falhou ao validar/salvar {arquivo_uf}: {erro}. Arquivo anterior mantido.")
            continue

        kb = arquivo_uf.stat().st_size / 1024
        print(f"[{uf}] Salvo com segurança em {arquivo_uf} ({len(municipios_uf)} municípios, {kb:.1f} KB)")

    if not resumo_ok:
        raise SystemExit("Nenhum dado baixado. Os arquivos atuais foram mantidos intactos.")

    indice = {
        "atualizado": hoje,
        "fonte": "infodengue",
        "estados": estados_confirmados,
    }
    validar_indice_estados(indice)
    arquivo_indice = pasta_data / "estados.json"
    salvar_json_atomico(arquivo_indice, indice, indent=2)

    print("\n================ RESUMO FINAL ================")
    print(f"Índice atualizado: {arquivo_indice} ({len(estados_confirmados)} estados)")
    print(f"Municípios baixados com sucesso: {len(resumo_ok)}")
    print(f"Municípios sem dados no InfoDengue: {len(resumo_sem_dados)}")
    print(f"Falhas: {len(resumo_falhas)}")
    if resumo_sem_dados:
        print("Sem dados:", ", ".join(resumo_sem_dados))
    if resumo_falhas:
        print("Detalhes das falhas:")
        for item in resumo_falhas:
            print(" -", item)


if __name__ == "__main__":
    main()

# Resultados de desempenho

Gerado em 2026-12-18T14:33:06.233Z · Node v24.19.0

> Medições locais (PostgreSQL 18 isolado, API NestJS e cliente na mesma máquina). Não representam produção.

## 100 registros

- Importação (job assíncrono): **1.4s** (69 registros/s) — status DONE, 100 empresas gravadas
- Conversão em leads (100): **0.9s**

| Endpoint | execuções | p50 (ms) | p95 (ms) | máx (ms) |
|---|---:|---:|---:|---:|
| GET /companies (página 1, 25 itens) | 20 | 21.1 | 31.9 | 35.3 |
| GET /companies?q= (busca por nome) | 20 | 15.6 | 19.9 | 26.4 |
| GET /companies (segmento+UF+porte) | 20 | 14.9 | 20.1 | 21.5 |
| GET /companies (última página) | 10 | 15.4 | 25.9 | 25.9 |
| GET /leads (ordenado por score) | 20 | 15.3 | 26.9 | 29.3 |
| GET /dashboard | 20 | 22 | 41.8 | 135.8 |
| GET /opportunities (funil) | 10 | 15.9 | 19.4 | 19.4 |

| Exportação | HTTP | tempo (ms) | tamanho (KB) |
|---|---:|---:|---:|
| CSV leads | 200 | 73.1 | 12 |
| Relatório executivo PDF | 200 | 58.8 | 3 |
| Relatório executivo XLSX | 200 | 44.7 | 7 |
| Relatório por segmento CSV | 200 | 16.5 | 0 |

## 1.000 registros

- Importação (job assíncrono): **5s** (198 registros/s) — status DONE, 1000 empresas gravadas
- Conversão em leads (1000): **9.5s**

| Endpoint | execuções | p50 (ms) | p95 (ms) | máx (ms) |
|---|---:|---:|---:|---:|
| GET /companies (página 1, 25 itens) | 20 | 15.8 | 28.6 | 29.6 |
| GET /companies?q= (busca por nome) | 20 | 14.6 | 18.5 | 19.1 |
| GET /companies (segmento+UF+porte) | 20 | 16.2 | 31.4 | 33 |
| GET /companies (última página) | 10 | 15.2 | 29 | 29 |
| GET /leads (ordenado por score) | 20 | 15.4 | 22 | 26.9 |
| GET /dashboard | 20 | 14.7 | 24 | 27.6 |
| GET /opportunities (funil) | 10 | 15.6 | 17.6 | 17.6 |

| Exportação | HTTP | tempo (ms) | tamanho (KB) |
|---|---:|---:|---:|
| CSV leads | 200 | 344.7 | 125 |
| Relatório executivo PDF | 200 | 18.4 | 3 |
| Relatório executivo XLSX | 200 | 21.9 | 7 |
| Relatório por segmento CSV | 200 | 37.7 | 0 |

## 10.000 registros

- Importação (job assíncrono): **58.1s** (172 registros/s) — status DONE, 10000 empresas gravadas
- Conversão em leads (2000): **17.5s**

| Endpoint | execuções | p50 (ms) | p95 (ms) | máx (ms) |
|---|---:|---:|---:|---:|
| GET /companies (página 1, 25 itens) | 20 | 15.8 | 21.2 | 22.3 |
| GET /companies?q= (busca por nome) | 20 | 14.9 | 19.3 | 28 |
| GET /companies (segmento+UF+porte) | 20 | 20.5 | 32.6 | 36.6 |
| GET /companies (última página) | 10 | 30.4 | 39.3 | 39.3 |
| GET /leads (ordenado por score) | 20 | 18.5 | 29 | 32.3 |
| GET /dashboard | 20 | 28 | 35 | 36.2 |
| GET /opportunities (funil) | 10 | 15.8 | 19.1 | 19.1 |

| Exportação | HTTP | tempo (ms) | tamanho (KB) |
|---|---:|---:|---:|
| CSV leads | 200 | 574.1 | 254 |
| Relatório executivo PDF | 200 | 52.9 | 3 |
| Relatório executivo XLSX | 200 | 45.1 | 7 |
| Relatório por segmento CSV | 200 | 54.5 | 0 |


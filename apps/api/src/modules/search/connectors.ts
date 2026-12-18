import { Injectable } from '@nestjs/common';
import { dedupeKey, formatPhone, normalizeSize, normalizeUrl, norm, onlyDigits } from '../../domain/utils';

export type FetchFn = typeof fetch;
export const HTTP_FETCH = 'HTTP_FETCH';

export type CompanyDraft = {
  name: string; tradeName?: string | null; cnpj?: string | null; cnae?: string | null; cnaeDescription?: string | null;
  segment?: string | null; state?: string | null; city?: string | null; neighborhood?: string | null; zip?: string | null; street?: string | null;
  lat?: number | null; lng?: number | null; size?: string | null; openedAt?: Date | null; registrationStatus?: string | null; capital?: number | null;
  website?: string | null; websiteStatus?: 'UNKNOWN' | 'FOUND' | 'NOT_IDENTIFIED'; social?: Record<string, string>; phone?: string | null; email?: string | null;
  source: string; sourceRef?: string | null; sourceUrl?: string | null; sourceLicense?: string | null;
  partners?: { name: string; role: string }[];
};

export class ConnectorError extends Error {
  constructor(public code: string, message: string, public retryable = true) { super(message); }
}

/** Categorias de segmento → tags OpenStreetMap (conjunto fechado e auditável). */
export const OSM_CATEGORIES: { keys: string[]; label: string; tags: string[][] }[] = [
  { keys: ['oficina', 'mecanica', 'auto center'], label: 'Oficina mecânica', tags: [['shop', 'car_repair']] },
  { keys: ['odontolog', 'dentista'], label: 'Clínica odontológica', tags: [['amenity', 'dentist']] },
  { keys: ['pizzaria'], label: 'Pizzaria', tags: [['amenity', 'restaurant'], ['cuisine', 'pizza']] },
  { keys: ['restaurante', 'lanchonete'], label: 'Restaurante', tags: [['amenity', 'restaurant']] },
  { keys: ['clinica', 'consultorio', 'medic'], label: 'Clínica médica', tags: [['amenity', 'clinic']] },
  { keys: ['academia', 'fitness'], label: 'Academia', tags: [['leisure', 'fitness_centre']] },
  { keys: ['advoca', 'escritorio juridico'], label: 'Advocacia', tags: [['office', 'lawyer']] },
  { keys: ['imobiliaria', 'imoveis'], label: 'Imobiliária', tags: [['office', 'estate_agent']] },
  { keys: ['salao', 'cabeleireir', 'beleza'], label: 'Salão de beleza', tags: [['shop', 'hairdresser']] },
  { keys: ['padaria', 'panificadora'], label: 'Padaria', tags: [['shop', 'bakery']] },
  { keys: ['farmacia', 'drogaria'], label: 'Farmácia', tags: [['amenity', 'pharmacy']] },
  { keys: ['hotel', 'pousada'], label: 'Hotel', tags: [['tourism', 'hotel']] },
  { keys: ['supermercado', 'mercado'], label: 'Supermercado', tags: [['shop', 'supermarket']] },
  { keys: ['contabil', 'contador'], label: 'Contabilidade', tags: [['office', 'accountant']] },
  { keys: ['escola', 'colegio'], label: 'Escola', tags: [['amenity', 'school']] },
  { keys: ['pet shop', 'petshop', 'veterinar'], label: 'Pet shop / veterinária', tags: [['shop', 'pet']] },
  { keys: ['loja de roupa', 'vestuario', 'moda'], label: 'Loja de roupas', tags: [['shop', 'clothes']] },
  { keys: ['autoescola'], label: 'Autoescola', tags: [['amenity', 'driving_school']] },
  { keys: ['otica'], label: 'Ótica', tags: [['shop', 'optician']] },
];

export function osmCategoryFor(segment: string) {
  const s = norm(segment);
  return OSM_CATEGORIES.find((c) => c.keys.some((k) => s.includes(k)));
}

export const BR_STATES = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

@Injectable()
export class OverpassConnector {
  readonly id = 'osm';
  readonly license = 'ODbL © colaboradores do OpenStreetMap';

  constructor(private fetchFn: FetchFn = fetch) {}

  static buildQuery(a: { segment: string; city: string; state: string; limit: number }): string {
    const cat = osmCategoryFor(a.segment);
    if (!cat) throw new ConnectorError('UNSUPPORTED_SEGMENT', `Segmento "${a.segment}" não possui mapeamento na fonte OpenStreetMap`, false);
    if (!BR_STATES.includes(a.state.toUpperCase())) throw new ConnectorError('INVALID_STATE', 'UF inválida', false);
    const filters = cat.tags.map(([k, v]) => `["${esc(k)}"="${esc(v)}"]`).join('');
    const limit = Math.min(Math.max(1, a.limit), 200);
    return `[out:json][timeout:40];area["ISO3166-2"="BR-${a.state.toUpperCase()}"]->.s;area["name"="${esc(a.city)}"]["boundary"="administrative"](area.s)->.a;nwr${filters}(area.a);out tags center ${limit};`;
  }

  async search(a: { segment: string; city: string; state: string; limit: number }): Promise<CompanyDraft[]> {
    const query = OverpassConnector.buildQuery(a);
    const cat = osmCategoryFor(a.segment)!;
    const endpoints = (process.env.OVERPASS_URLS || 'https://overpass-api.de/api/interpreter').split(',').map((s) => s.trim());
    let lastErr = 'sem resposta';
    for (const url of endpoints) {
      try {
        const res = await this.fetchFn(url, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'WalletzLeadsAI/1.0 (+https://walletzcorp.com)' },
          body: new URLSearchParams({ data: query }).toString(),
          signal: AbortSignal.timeout(60000),
        });
        if (!res.ok) { lastErr = `HTTP ${res.status}`; continue; }
        const text = await res.text();
        let json: any;
        try { json = JSON.parse(text); } catch { lastErr = 'resposta inválida (servidor sobrecarregado)'; continue; }
        return (json.elements ?? []).filter((e: any) => e.tags?.name).map((e: any): CompanyDraft => {
          const t = e.tags;
          const website = normalizeUrl(t.website || t['contact:website'] || t.url);
          const social: Record<string, string> = {};
          for (const n of ['instagram', 'facebook', 'linkedin']) if (t[`contact:${n}`] || t[n]) social[n] = t[`contact:${n}`] || t[n];
          return {
            name: t.name, segment: cat.label, state: a.state.toUpperCase(), city: t['addr:city'] || a.city,
            neighborhood: t['addr:suburb'] || null, zip: t['addr:postcode'] || null,
            street: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', ') || null,
            lat: e.lat ?? e.center?.lat ?? null, lng: e.lon ?? e.center?.lon ?? null,
            phone: formatPhone(t.phone || t['contact:phone'] || t['contact:mobile']), email: t.email || t['contact:email'] || null,
            website, websiteStatus: website ? 'FOUND' : 'NOT_IDENTIFIED', social,
            source: 'osm', sourceRef: `${e.type}/${e.id}`, sourceUrl: `https://www.openstreetmap.org/${e.type}/${e.id}`, sourceLicense: this.license,
          };
        });
      } catch (e: any) {
        lastErr = e?.name === 'TimeoutError' ? 'tempo esgotado' : String(e?.message ?? e);
      }
    }
    throw new ConnectorError('SOURCE_UNAVAILABLE', `Fonte OpenStreetMap indisponível: ${lastErr}`, true);
  }
}

@Injectable()
export class BrasilApiConnector {
  readonly id = 'brasilapi';
  readonly license = 'Dados abertos da Receita Federal via BrasilAPI';

  constructor(private fetchFn: FetchFn = fetch) {}

  async cnpj(cnpjInput: string): Promise<CompanyDraft> {
    const cnpj = onlyDigits(cnpjInput);
    let res: Response;
    try {
      res = await this.fetchFn(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, { headers: { 'user-agent': 'WalletzLeadsAI/1.0' }, signal: AbortSignal.timeout(20000) });
    } catch (e: any) {
      throw new ConnectorError('SOURCE_UNAVAILABLE', `BrasilAPI indisponível: ${e?.message ?? e}`, true);
    }
    if (res.status === 404) throw new ConnectorError('NOT_FOUND', 'CNPJ não encontrado na base da Receita Federal', false);
    if (res.status === 400) throw new ConnectorError('INVALID', 'CNPJ inválido', false);
    if (!res.ok) throw new ConnectorError('SOURCE_UNAVAILABLE', `BrasilAPI respondeu HTTP ${res.status}`, true);
    const j: any = await res.json();
    const ddd = (j.ddd_telefone_1 ?? '').toString();
    return {
      name: j.razao_social, tradeName: j.nome_fantasia || null, cnpj: j.cnpj ?? cnpj,
      cnae: j.cnae_fiscal ? String(j.cnae_fiscal) : null, cnaeDescription: j.cnae_fiscal_descricao ?? null,
      segment: j.cnae_fiscal_descricao ?? null, state: j.uf ?? null, city: j.municipio ?? null, neighborhood: j.bairro ?? null,
      zip: j.cep ? String(j.cep) : null, street: [j.descricao_tipo_de_logradouro, j.logradouro, j.numero].filter(Boolean).join(' ') || null,
      size: normalizeSize(j.porte), openedAt: j.data_inicio_atividade ? new Date(j.data_inicio_atividade) : null,
      registrationStatus: j.descricao_situacao_cadastral ?? null, capital: typeof j.capital_social === 'number' ? j.capital_social : null,
      phone: ddd ? formatPhone(ddd) : null, email: j.email ? String(j.email).toLowerCase() : null,
      source: 'brasilapi', sourceRef: `cnpj:${cnpj}`, sourceUrl: `https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, sourceLicense: this.license,
      partners: (j.qsa ?? []).map((q: any) => ({ name: q.nome_socio, role: q.qualificacao_socio })).filter((p: any) => p.name),
    };
  }
}

export { dedupeKey };

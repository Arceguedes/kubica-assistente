import { Injectable } from '@nestjs/common';
import { formatarReais } from '../catalogo/dinheiro.js';
import {
  ETAPAS_FUNIL,
  MOTIVOS_PLANO_B,
  PainelRepository,
  type EtapaFunil,
  type NumerosPainel,
  type PassagemAberta,
} from './painel.repository.js';

export const ROTULOS_FUNIL: Record<EtapaFunil, string> = {
  mensagem_recebida: 'Conversaram',
  opcoes_mostradas: 'Viram opções',
  resumo_pedido: 'Receberam resumo',
  link_gerado: 'Geraram link',
  pago: 'Pagaram',
};

export interface Painel {
  periodoDias: number;
  geradoEm: string;
  conversas: number;
  funil: {
    etapa: EtapaFunil;
    rotulo: string;
    conversas: number;
    taxa: string;
  }[];
  intencoes: Record<string, number>;
  passagens: Record<string, number>;
  planoB: number;
  respostas: NumerosPainel['respostas'];
  pedidos: { pagos: number; receita: string; ticketMedio: string | null };
  fila: (PassagemAberta & { esperandoMin: number })[];
}

@Injectable()
export class PainelService {
  constructor(private readonly repo: PainelRepository) {}

  async montar(dias: number, agora = new Date()): Promise<Painel> {
    const [n, fila] = await Promise.all([
      this.repo.numeros(dias),
      this.repo.fila(),
    ]);
    const topo = n.funil.mensagem_recebida;
    return {
      periodoDias: dias,
      geradoEm: agora.toISOString(),
      conversas: n.conversas,
      funil: ETAPAS_FUNIL.map((etapa) => ({
        etapa,
        rotulo: ROTULOS_FUNIL[etapa],
        conversas: n.funil[etapa],
        taxa: porcentagem(n.funil[etapa], topo),
      })),
      intencoes: n.intencoes,
      passagens: n.passagens,
      planoB: MOTIVOS_PLANO_B.reduce((s, m) => s + (n.passagens[m] ?? 0), 0),
      respostas: n.respostas,
      pedidos: {
        pagos: n.pedidos.pagos,
        receita: formatarReais(n.pedidos.receitaCentavos),
        ticketMedio: n.pedidos.pagos
          ? formatarReais(
              Math.round(n.pedidos.receitaCentavos / n.pedidos.pagos),
            )
          : null,
      },
      fila: fila.map((p) => ({
        ...p,
        esperandoMin: Math.max(
          0,
          Math.floor(
            (agora.getTime() - new Date(p.avisadoEm).getTime()) / 60_000,
          ),
        ),
      })),
    };
  }

  resolver(conversaId: string): Promise<boolean> {
    return this.repo.resolver(conversaId);
  }
}

/** 3 de 10 → "30%"; sem base → "-". */
export function porcentagem(parte: number, total: number): string {
  if (!total) return '-';
  return `${Math.round((parte / total) * 100)}%`;
}

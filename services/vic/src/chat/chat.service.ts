import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ConversasRepository,
  type Canal,
} from '../conversas/conversas.repository.js';
import { EventosService } from '../eventos/eventos.service.js';
import { RegistroFerramentas } from '../ferramentas/registro.js';
import { rodarLaco, type FimLaco } from '../ia/laco-ferramentas.js';
import { ModeloLinguagem, type Mensagem } from '../ia/modelo-linguagem.js';
import {
  PessoaService,
  type MotivoPassagem,
} from '../pessoa/pessoa.service.js';
import { AVISO_LGPD, FRASE_EQUIPE, SYSTEM_PROMPT } from '../prompt.js';
import { ChatRepository, type MensagemSalva } from './chat.repository.js';

export const MAX_TOKENS = 600;
export { MAX_RODADAS_FERRAMENTA } from '../ia/laco-ferramentas.js';

export interface OpcoesResposta {
  canal?: Canal;
  contato?: string;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly repo: ChatRepository,
    @Inject(ModeloLinguagem) private readonly modelo: ModeloLinguagem,
    @Inject(RegistroFerramentas)
    private readonly ferramentas: RegistroFerramentas,
    private readonly conversas: ConversasRepository,
    private readonly eventos: EventosService,
    private readonly pessoa: PessoaService,
  ) {}

  /**
   * Devolve a resposta aos pedaços (streaming). Regras que ficam no código:
   * aviso de LGPD na 1ª resposta, bot pausado quando a conversa espera pessoa
   * e plano B sem IA (falha, resposta vazia ou ferramenta demais → FRASE_EQUIPE
   * e conversa passada para pessoa). Só texto vai para a cliente e o banco.
   */
  async *responder(
    conversaId: string,
    mensagem: string,
    opcoes: OpcoesResposta = {},
  ): AsyncGenerator<string, void, void> {
    const inicio = Date.now();
    const conversa = await this.conversas.garantir(
      conversaId,
      opcoes.canal,
      opcoes.contato,
    );
    await this.eventos.registrar({ conversaId, tipo: 'mensagem_recebida' });

    if (conversa.estado === 'aguardando_pessoa') {
      // Bot pausado: a mensagem fica guardada para a equipe e ninguém responde.
      await this.repo.gravarMensagem(conversaId, mensagem);
      return;
    }

    let resposta = '';
    if (!conversa.avisoLgpdEm) {
      resposta = `${AVISO_LGPD}\n\n`;
      yield resposta;
    }

    const historico = await this.repo.ultimas(conversaId, 20);
    let textoIa = '';
    let fim: FimLaco | 'falha_ia' = 'ok';
    try {
      const laco = rodarLaco({
        modelo: this.modelo,
        sistema: SYSTEM_PROMPT,
        mensagens: montarMensagens(historico, mensagem),
        ferramentas: this.ferramentas,
        maxTokens: MAX_TOKENS,
        logger: this.logger,
      });
      for (;;) {
        const passo = await laco.next();
        if (passo.done) {
          fim = passo.value;
          break;
        }
        textoIa += passo.value;
        yield passo.value;
      }
    } catch (err) {
      fim = 'falha_ia';
      this.logger.error(
        `IA falhou na conversa ${conversaId}: ${err instanceof Error ? err.message : 'erro'}`,
      );
    }

    const motivo = motivoPlanoB(fim, textoIa);
    if (motivo && motivo !== 'ia_pediu_equipe') {
      const frase = (textoIa.trim() ? '\n\n' : '') + FRASE_EQUIPE;
      textoIa += frase;
      yield frase;
    }
    resposta += textoIa;

    await this.repo.gravarTroca(conversaId, mensagem, resposta);
    if (!conversa.avisoLgpdEm) await this.conversas.marcarAvisoLgpd(conversaId);
    if (motivo) await this.pessoa.passar(conversaId, motivo);
    await this.eventos.registrar({
      conversaId,
      tipo: 'resposta_enviada',
      duracaoMs: Date.now() - inicio,
    });
  }
}

/** Quando a conversa vai para pessoa (undefined = segue com o bot). */
export function motivoPlanoB(
  fim: FimLaco | 'falha_ia',
  textoIa: string,
): MotivoPassagem | undefined {
  if (fim === 'falha_ia') return 'falha_ia';
  if (fim === 'limite_ferramentas') return 'limite_ferramentas';
  if (!textoIa.trim()) return 'resposta_vazia';
  if (textoIa.trim() === FRASE_EQUIPE) return 'ia_pediu_equipe';
  return undefined;
}

/** A conversa tem que começar com uma mensagem da cliente. */
export function montarMensagens(
  historico: MensagemSalva[],
  mensagem: string,
): Mensagem[] {
  const inicio = historico.findIndex((m) => m.papel === 'user');
  const util = inicio === -1 ? [] : historico.slice(inicio);
  return [
    ...util.map((m): Mensagem => ({
      papel: m.papel === 'user' ? 'usuario' : 'assistente',
      partes: [{ tipo: 'texto', texto: m.texto }],
    })),
    { papel: 'usuario', partes: [{ tipo: 'texto', texto: mensagem }] },
  ];
}

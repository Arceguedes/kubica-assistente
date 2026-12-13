import { Injectable, Logger } from '@nestjs/common';
import {
  AtendimentoService,
  type Recebida,
} from '../whatsapp/atendimento.service.js';
import { mascararWaId } from '../whatsapp/mascarar.js';

interface MensagemWhatsApp {
  from?: string;
  id?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string };
  };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string };
}

interface StatusWhatsApp {
  id?: string;
  status?: string;
  recipient_id?: string;
  errors?: { code?: number; title?: string }[];
}

interface ValorWhatsApp {
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: MensagemWhatsApp[];
  statuses?: StatusWhatsApp[];
}

export interface EventoWhatsApp {
  entry?: { changes?: { value?: ValorWhatsApp }[] }[];
}

/**
 * Lê o evento do webhook: mensagens vão para o atendimento (VIC); status
 * (enviado, entregue, lido, falhou) só vão para o log. No log, o wa_id sai
 * mascarado e o texto da cliente não aparece (só o tamanho).
 */
@Injectable()
export class WebhookService {
  private readonly logger = new Logger('WebhookWhatsApp');

  constructor(private readonly atendimento: AtendimentoService) {}

  /** Devolve quando todas as mensagens do evento foram atendidas. */
  async registrar(evento: EventoWhatsApp): Promise<void> {
    const atendimentos: Promise<void>[] = [];
    for (const entrada of evento?.entry ?? []) {
      for (const mudanca of entrada?.changes ?? []) {
        const valor = mudanca?.value;
        for (const mensagem of valor?.messages ?? []) {
          const recebida = paraRecebida(mensagem, valor?.contacts);
          if (!recebida) continue;
          this.logger.log(
            `mensagem wa_id=${mascararWaId(recebida.contato)} type=${recebida.tipo} id=${recebida.id} ` +
              (recebida.botaoId
                ? 'botao'
                : `tamanho=${recebida.texto?.length ?? 0}`),
          );
          atendimentos.push(this.atendimento.receber(recebida));
        }
        for (const status of valor?.statuses ?? []) {
          this.registrarStatus(status);
        }
      }
    }
    await Promise.all(atendimentos);
  }

  private registrarStatus(s: StatusWhatsApp): void {
    const erro = s.errors?.length
      ? ` erro=${s.errors.map((e) => `${e.code}:${e.title}`).join(',')}`
      : '';
    this.logger.log(
      `status ${s.status} id=${s.id} wa_id=${mascararWaId(s.recipient_id)}${erro}`,
    );
  }
}

/**
 * Texto (ou legenda), id do botão clicado e nome do perfil (contacts[] do
 * mesmo evento, pelo wa_id); sem from/id, ignora.
 */
export function paraRecebida(
  m: MensagemWhatsApp,
  contatos: ValorWhatsApp['contacts'] = [],
): Recebida | undefined {
  if (!m.from || !m.id) return undefined;
  const botaoId =
    m.interactive?.type === 'button_reply'
      ? m.interactive.button_reply?.id
      : undefined;
  const texto =
    m.text?.body ??
    m.button?.text ??
    m.interactive?.list_reply?.title ??
    m.image?.caption ??
    m.video?.caption ??
    m.document?.caption;
  return {
    id: m.id,
    canal: 'whatsapp',
    contato: m.from,
    tipo: m.type ?? '?',
    texto,
    botaoId,
    ...nomeDoPerfil(contatos, m.from),
  };
}

function nomeDoPerfil(
  contatos: NonNullable<ValorWhatsApp['contacts']>,
  waId: string,
): { nome?: string } {
  const nome = contatos.find((c) => c?.wa_id === waId)?.profile?.name?.trim();
  return nome ? { nome } : {};
}

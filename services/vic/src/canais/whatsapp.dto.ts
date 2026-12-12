import { IsString, Length, Matches } from 'class-validator';

/** wa_id: só dígitos (DDI + DDD + número). */
const WA_ID = /^\d{8,20}$/;

export class MensagemWhatsappDto {
  @Matches(WA_ID)
  waId!: string;

  @IsString()
  @Length(1, 4096)
  mensagem!: string;
}

export class BotaoWhatsappDto {
  @Matches(WA_ID)
  waId!: string;

  @IsString()
  @Length(1, 256)
  botaoId!: string;
}

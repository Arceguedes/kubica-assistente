import { IsOptional, IsString, Length } from 'class-validator';

/**
 * Quem fala, em cada canal: no WhatsApp, o wa_id (só dígitos); na demo, o
 * id da conversa que a página gerou (UUID). O controller confere o formato
 * pelo canal da rota.
 */
export class MensagemCanalDto {
  @IsString()
  @Length(1, 64)
  contato!: string;

  @IsString()
  @Length(1, 4096)
  mensagem!: string;

  /** WhatsApp: nome do perfil (contacts[].profile.name), quando veio. */
  @IsOptional()
  @IsString()
  @Length(0, 256)
  nome?: string;
}

export class BotaoCanalDto {
  @IsString()
  @Length(1, 64)
  contato!: string;

  @IsString()
  @Length(1, 256)
  botaoId!: string;
}

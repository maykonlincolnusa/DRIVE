import type { RawTransportMessage, VehicleTransportAdapter } from "../domain/types.js";

/**
 * Contrato para Linux SocketCAN. A implementação concreta deve encapsular a biblioteca
 * escolhida e nunca expor detalhes de socket ao domínio.
 */
export class SocketCanAdapter implements VehicleTransportAdapter {
  readonly name: string;

  constructor(private readonly options: { channel: string; bitrate: number; fd?: boolean }) {
    this.name = `SocketCAN ${options.channel}`;
  }

  async connect(): Promise<void> {
    throw new Error(`SocketCAN ainda não configurado para ${this.options.channel}. Implemente este adapter com a biblioteca homologada para o gateway.`);
  }

  async disconnect(): Promise<void> {}

  subscribe(_onMessage: (message: RawTransportMessage) => void): () => void {
    return () => undefined;
  }
}

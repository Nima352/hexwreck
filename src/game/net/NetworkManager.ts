import type {
  EmoteType,
  NetPacket,
  PlayerConfig,
  WizardInput,
} from '../types';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface NetworkListener {
  onStatusChange?: (status: ConnectionStatus, message: string) => void;
  onPacket?: (packet: NetPacket) => void;
}

/**
 * Decoupled LAN WebSocket client adapter.
 * Ready to connect to a local HEXWRECK LAN relay server (ws://<ip>:8080)
 * using the structured JOIN, LOBBY_UPDATE, INPUT, STATE_SNAPSHOT, EMOTE, and ROUND_END packets.
 */
export class NetworkManager {
  private ws: WebSocket | null = null;
  private listener: NetworkListener = {};
  public status: ConnectionStatus = 'disconnected';
  public serverUrl = 'ws://192.168.1.10:8080';
  public statusMessage = 'Offline · Ready for local LAN server';
  private tickCounter = 0;

  public setListener(listener: NetworkListener): void {
    this.listener = listener;
  }

  private updateStatus(status: ConnectionStatus, message: string): void {
    this.status = status;
    this.statusMessage = message;
    this.listener.onStatusChange?.(status, message);
  }

  public connect(url: string, localPlayer: PlayerConfig): void {
    this.disconnect();
    const trimmed = url.trim();
    if (!trimmed.startsWith('ws://') && !trimmed.startsWith('wss://')) {
      this.updateStatus('error', 'URL must start with ws:// or wss://');
      return;
    }

    this.serverUrl = trimmed;
    this.updateStatus('connecting', `Dialing ${trimmed}...`);

    try {
      const socket = new WebSocket(trimmed);
      this.ws = socket;

      const timeout = window.setTimeout(() => {
        if (this.ws === socket && socket.readyState === WebSocket.CONNECTING) {
          socket.close();
          this.updateStatus(
            'error',
            `No LAN server responded at ${trimmed} (start your LAN server or launch Solo / 2P practice)`
          );
        }
      }, 3500);

      socket.onopen = () => {
        window.clearTimeout(timeout);
        this.updateStatus('connected', `Connected to ${trimmed}`);
        this.send({ type: 'JOIN', player: localPlayer });
      };

      socket.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as NetPacket;
          if (parsed && typeof parsed.type === 'string') {
            this.listener.onPacket?.(parsed);
          }
        } catch {
          // Ignore malformed packet
        }
      };

      socket.onerror = () => {
        window.clearTimeout(timeout);
        this.updateStatus(
          'error',
          `Could not reach ${trimmed} · Check LAN IP & port 8080`
        );
      };

      socket.onclose = () => {
        window.clearTimeout(timeout);
        if (this.status === 'connected') {
          this.updateStatus('disconnected', 'Disconnected from LAN server');
        }
        if (this.ws === socket) {
          this.ws = null;
        }
      };
    } catch {
      this.updateStatus('error', `Invalid WebSocket endpoint: ${trimmed}`);
    }
  }

  public disconnect(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.updateStatus('disconnected', 'Offline · Ready for local LAN server');
  }

  public send(packet: NetPacket): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(packet));
      return true;
    } catch {
      return false;
    }
  }

  public sendInput(playerId: string, input: WizardInput): void {
    if (this.status !== 'connected') return;
    this.send({
      type: 'INPUT',
      playerId,
      tick: this.tickCounter++,
      input,
    });
  }

  public sendEmote(playerId: string, emote: EmoteType): void {
    if (this.status !== 'connected') return;
    this.send({ type: 'EMOTE', playerId, emote });
  }
}

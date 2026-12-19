import { useEffect, useRef, useState } from 'react';
import {
  AudioSettings,
  EmoteType,
  GameScreen,
  HatStyle,
  HudSnapshot,
  MapId,
  RoundSummaryData,
} from './game/types';
import { GameEngine } from './game/GameEngine';
import type { ConnectionStatus } from './game/net/NetworkManager';
import { TitleScreen } from './components/TitleScreen';
import { LanLobby } from './components/LanLobby';
import { GameHud } from './components/GameHud';
import { RoundSummaryModal } from './components/RoundSummaryModal';
import { PauseModal } from './components/PauseModal';
import { ControlsGuideModal } from './components/ControlsGuideModal';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [screen, setScreen] = useState<GameScreen>('title');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [summary, setSummary] = useState<RoundSummaryData | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  // Match & Wizard Customization State
  const [selectedMap, setSelectedMap] = useState<MapId>('ruined_spire');
  const [botCount, setBotCount] = useState<number>(3);
  const [playerName, setPlayerName] = useState<string>('Arcanist');
  const [paletteId, setPaletteId] = useState<string>('cyan');
  const [hatStyle, setHatStyle] = useState<HatStyle>('pointy');

  // LAN WebSocket State
  const [serverUrl, setServerUrl] = useState<string>('ws://192.168.1.10:8080');
  const [netStatus, setNetStatus] = useState<ConnectionStatus>('disconnected');
  const [netMessage, setNetMessage] = useState<string>('Offline · Ready for local LAN server');

  // Audio & CRT Preferences
  const [audio, setAudio] = useState<AudioSettings>({
    muted: false,
    sfxVolume: 0.75,
    musicEnabled: false,
    crtEnabled: true,
  });

  // Mount GameEngine once and never tear it down on HUD re-renders!
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new GameEngine(canvas, {
      onHudUpdate: (snap) => setHud(snap),
      onRoundSummary: (data) => setSummary(data),
      onScreenChange: (nextScreen) => setScreen(nextScreen),
    });

    engine.net.setListener({
      onStatusChange: (status, msg) => {
        setNetStatus(status);
        setNetMessage(msg);
      },
    });

    engineRef.current = engine;
    engine.start();

    // Support ?autostart=1 query param for instant jump into Solo Chaos gameplay
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startNewMatch({
        mode: 'solo',
        mapId: 'ruined_spire',
        botCount: 3,
        p1Profile: { name: 'Arcanist', paletteId: 'cyan', hatStyle: 'pointy' },
      });
    }

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // Keep latest start options accessible to global keyboard shortcuts
  const latestConfigRef = useRef({ selectedMap, botCount, playerName, paletteId, hatStyle, screen, guideOpen });
  latestConfigRef.current = { selectedMap, botCount, playerName, paletteId, hatStyle, screen, guideOpen };

  const startSolo = () => {
    const cfg = latestConfigRef.current;
    (document.activeElement as HTMLElement | null)?.blur?.();
    engineRef.current?.startNewMatch({
      mode: 'solo',
      mapId: cfg.selectedMap,
      botCount: cfg.botCount,
      p1Profile: {
        name: cfg.playerName || 'Arcanist',
        paletteId: cfg.paletteId,
        hatStyle: cfg.hatStyle,
      },
    });
  };

  const startLocal2P = () => {
    const cfg = latestConfigRef.current;
    (document.activeElement as HTMLElement | null)?.blur?.();
    engineRef.current?.startNewMatch({
      mode: 'local2p',
      mapId: cfg.selectedMap,
      botCount: Math.min(cfg.botCount, 4),
      p1Profile: {
        name: cfg.playerName || 'Arcanist',
        paletteId: cfg.paletteId,
        hatStyle: cfg.hatStyle,
      },
      p2Profile: {
        name: 'Pyromancer',
        paletteId: cfg.paletteId === 'crimson' ? 'gold' : 'crimson',
        hatStyle: 'crown',
      },
    });
  };

  // Global Keyboard Shortcuts (Enter/Space on Title, Esc/P Pause, M Mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const cur = latestConfigRef.current;
      if (cur.guideOpen) {
        if (e.code === 'Escape') setGuideOpen(false);
        return;
      }

      if (cur.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startSolo();
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (cur.screen === 'playing' || cur.screen === 'paused') {
          e.preventDefault();
          engineRef.current?.togglePause();
        }
        return;
      }

      if (e.code === 'KeyM') {
        setAudio((prev) => {
          const muted = !prev.muted;
          engineRef.current?.sound.setMuted(muted);
          return { ...prev, muted };
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectMap = (mapId: MapId) => {
    setSelectedMap(mapId);
    if (screen === 'title' || screen === 'lobby') {
      engineRef.current?.startTitleDemo(mapId);
    }
  };

  const handleToggleMute = () => {
    setAudio((prev) => {
      const muted = !prev.muted;
      engineRef.current?.sound.setMuted(muted);
      return { ...prev, muted };
    });
  };

  const handleToggleMusic = () => {
    setAudio((prev) => {
      const musicEnabled = !prev.musicEnabled;
      engineRef.current?.sound.setMusicEnabled(musicEnabled);
      return { ...prev, musicEnabled };
    });
  };

  const handleToggleCrt = () => {
    setAudio((prev) => ({ ...prev, crtEnabled: !prev.crtEnabled }));
  };

  const handleConnectLan = () => {
    engineRef.current?.net.connect(serverUrl, {
      id: 'p1',
      name: playerName.trim() || 'Arcanist',
      paletteId,
      hatStyle,
      controlType: 'p1',
    });
  };

  const handleDisconnectLan = () => {
    engineRef.current?.net.disconnect();
  };

  const handleTriggerEmote = (emote: EmoteType) => {
    engineRef.current?.triggerEmote(emote);
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#070912] flex items-center justify-center">
      {/* Isolated Full-Viewport Native 480x270 Pixel Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className="pixel-canvas block max-w-full max-h-full aspect-video w-full h-auto cursor-crosshair"
        style={{ width: 'min(100vw, calc(100vh * 16 / 9))', height: 'min(100vh, calc(100vw * 9 / 16))' }}
      />

      {/* Optional Subtle CRT Scanline + Vignette Overlay */}
      {audio.crtEnabled && (
        <div className="crt-overlay fixed inset-0 z-10 pointer-events-none" aria-hidden="true" />
      )}

      {/* Title Screen */}
      {screen === 'title' && (
        <TitleScreen
          selectedMap={selectedMap}
          botCount={botCount}
          onSelectMap={handleSelectMap}
          onChangeBotCount={setBotCount}
          onStartSolo={startSolo}
          onStartLocal2P={startLocal2P}
          onOpenLanLobby={() => engineRef.current?.setScreen('lobby')}
          onOpenGuide={() => setGuideOpen(true)}
        />
      )}

      {/* LAN Arena & Wizard Customizer */}
      {screen === 'lobby' && (
        <LanLobby
          playerName={playerName}
          paletteId={paletteId}
          hatStyle={hatStyle}
          selectedMap={selectedMap}
          serverUrl={serverUrl}
          netStatus={netStatus}
          netMessage={netMessage}
          onChangeName={setPlayerName}
          onChangePalette={setPaletteId}
          onChangeHat={setHatStyle}
          onSelectMap={handleSelectMap}
          onChangeServerUrl={setServerUrl}
          onConnect={handleConnectLan}
          onDisconnect={handleDisconnectLan}
          onLaunchArena={startSolo}
          onBack={() => engineRef.current?.setScreen('title')}
        />
      )}

      {/* Active Gameplay Diegetic HUD */}
      {(screen === 'playing' || screen === 'paused') && hud && (
        <GameHud
          hud={hud}
          audio={audio}
          onToggleMute={handleToggleMute}
          onToggleMusic={handleToggleMusic}
          onToggleCrt={handleToggleCrt}
          onOpenGuide={() => setGuideOpen(true)}
          onTogglePause={() => engineRef.current?.togglePause()}
          onTriggerEmote={handleTriggerEmote}
        />
      )}

      {/* Pause Modal */}
      {screen === 'paused' && (
        <PauseModal
          audio={audio}
          onResume={() => engineRef.current?.togglePause()}
          onRestartRound={() => engineRef.current?.restartCurrentRound()}
          onOpenGuide={() => setGuideOpen(true)}
          onToggleMute={handleToggleMute}
          onToggleMusic={handleToggleMusic}
          onToggleCrt={handleToggleCrt}
          onQuitToTitle={() => engineRef.current?.startTitleDemo(selectedMap)}
        />
      )}

      {/* Round Summary & Match Victory Modal */}
      {(screen === 'round_summary' || screen === 'match_over') && summary && (
        <RoundSummaryModal
          summary={summary}
          onNextRound={(rotate) => engineRef.current?.startNextRound(rotate)}
          onPlayAgain={startSolo}
          onQuitToTitle={() => engineRef.current?.startTitleDemo(selectedMap)}
        />
      )}

      {/* Spells & Controls Guide Modal */}
      {guideOpen && <ControlsGuideModal onClose={() => setGuideOpen(false)} />}
    </main>
  );
}

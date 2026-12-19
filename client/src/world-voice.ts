// Claude 31.10: голосовой чат мира, прототип «рация» (удерживай и говори). Клиент LiveKit (SFU), грузится только при первом нажатии.
// Токен выдаёт сервер (wchat.mjs, op vtoken) после проверки подписи Telegram. Тот же бан/мьют, что и в текстовом чате.
// Режим «рядом»: громкость каждого собеседника по расстоянию (setProximity), подписку по зонам ведёт сервер (этап 2 плана).
import type { Room, RemoteParticipant } from 'livekit-client';

export interface VoiceApi { token: () => Promise<{ url: string; room: string; token: string; canSpeak: boolean } | null> }
type LK = typeof import('livekit-client');

let lk: LK | null = null, room: Room | null = null, api: VoiceApi | null = null, connecting: Promise<boolean> | null = null;
let btn: HTMLButtonElement | null = null, who: HTMLElement | null = null, canSpeak = true, talking = false, wantTalk = false;
const speaking = new Set<string>();
const audios = new Map<string, HTMLMediaElement[]>();

const names = (): string => [...speaking].map((id) => room?.remoteParticipants.get(id)?.name || '').filter(Boolean).slice(0, 3).join(', ');
function paint(): void {
  if (!btn) return;
  btn.classList.toggle('on', talking); btn.classList.toggle('live', !!room && room.state === 'connected');
  if (who) who.textContent = speaking.size ? '🔊 ' + names() : '';
}

async function ensure(): Promise<boolean> {
  if (room && room.state === 'connected') return true;
  if (connecting) return connecting;
  connecting = (async () => {
    try {
      const t = await api!.token(); if (!t) return false;
      canSpeak = t.canSpeak;
      lk = lk || await import('livekit-client');
      const r = new lk.Room({ adaptiveStream: true, dynacast: true, audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      r.on(lk.RoomEvent.TrackSubscribed, (track, _pub, p) => {
        if (track.kind !== 'audio') return;
        const el = track.attach(); el.style.display = 'none'; document.body.appendChild(el);
        audios.set(p.identity, [...(audios.get(p.identity) || []), el]);
      });
      r.on(lk.RoomEvent.TrackUnsubscribed, (track, _pub, p) => { track.detach().forEach((e) => e.remove()); audios.delete(p.identity); });
      r.on(lk.RoomEvent.ActiveSpeakersChanged, (sp) => { speaking.clear(); sp.forEach((s) => { if (!s.isLocal) speaking.add(s.identity); }); paint(); });
      r.on(lk.RoomEvent.Disconnected, () => { room = null; talking = false; paint(); });
      await r.connect(t.url, t.token, { autoSubscribe: true });
      room = r; await r.startAudio().catch(() => { /* нужен жест, он у нас есть: нажатие кнопки */ });
      paint(); return true;
    } catch (e) { console.warn('[voice]', e); return false; } finally { connecting = null; }
  })();
  return connecting;
}

async function toggleListen(): Promise<void> {
  if (room && room.state === 'connected') { try { room.disconnect(); } catch { /* */ } room = null; speaking.clear(); talking = false; paint(); return; }
  await ensure(); paint();
}

async function talk(on: boolean): Promise<void> {
  wantTalk = on;
  if (on) {
    if (!(await ensure()) || !room || !canSpeak || !wantTalk) { paint(); return; }
    try { await room.localParticipant.setMicrophoneEnabled(true); talking = true; } catch (e) { console.warn('[voice] микрофон', e); talking = false; if (who) who.textContent = 'Нет доступа к микрофону'; }
  } else if (room) { talking = false; try { await room.localParticipant.setMicrophoneEnabled(false); } catch { /* */ } }
  paint();
}

/** Громкость по расстоянию: others — [{id, d}] (d в метрах мира), радиус слышимости R. Вызывать раз в секунду из цикла мира. */
export function setProximity(others: { id: string; d: number }[], R = 60): void {
  if (!room) return;
  for (const o of others) { const p = room.remoteParticipants.get(o.id) as RemoteParticipant | undefined; if (p) p.setVolume(Math.max(0, Math.min(1, 1 - o.d / R))); }
}

export function mountPtt(host: HTMLElement, a: VoiceApi): void {
  api = a;
  btn = document.createElement('button'); btn.type = 'button'; btn.className = 'wc-ptt'; btn.setAttribute('aria-label', 'Рация'); btn.innerHTML = '🎙';
  who = document.createElement('div'); who.className = 'wc-who'; who.setAttribute('data-noi18n', '');
  host.insertBefore(btn, host.firstChild); (host.parentElement || host).appendChild(who);
  // короткое касание: включить/выключить прослушивание мира; удержание дольше 0,25 с: говорить (рация)
  let holdT = 0, held = false;
  const down = (e: Event): void => { e.preventDefault(); held = false; window.clearTimeout(holdT); holdT = window.setTimeout(() => { held = true; holdT = 0; void talk(true); }, 250); };
  const up = (e: Event): void => {
    e.preventDefault();
    if (holdT) { window.clearTimeout(holdT); holdT = 0; void toggleListen(); }
    else if (held) { held = false; void talk(false); }
  };
  btn.addEventListener('pointerdown', down); btn.addEventListener('pointerup', up);
  const cancel = (): void => { if (holdT) { window.clearTimeout(holdT); holdT = 0; } else if (held) { held = false; void talk(false); } };
  btn.addEventListener('pointercancel', cancel); btn.addEventListener('pointerleave', cancel);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  (window as unknown as { __kwVoice?: unknown }).__kwVoice = {
    talk, connect: ensure, toggle: toggleListen,
    state: () => ({ connected: room?.state, talking, speaking: [...speaking], remote: room ? [...room.remoteParticipants.values()].map((p) => ({ id: p.identity, name: p.name, audio: [...p.audioTrackPublications.values()].map((t) => ({ sub: t.isSubscribed, muted: t.isMuted })) })) : [] }),
    stats: async () => { if (!room) return null; const out: Record<string, number> = { inBytes: 0, inPackets: 0, inLevelMax: 0 }; for (const p of room.remoteParticipants.values()) for (const pub of p.audioTrackPublications.values()) { const tr = pub.track as unknown as { getReceiverStats?: () => Promise<{ bytesReceived?: number; packetsReceived?: number; audioLevel?: number } | undefined> } | undefined; const s = await tr?.getReceiverStats?.(); if (s) { out.inBytes += s.bytesReceived || 0; out.inPackets += s.packetsReceived || 0; out.inLevelMax = Math.max(out.inLevelMax, s.audioLevel || 0); } } return out; },
  };
  paint();
}

export function unmountPtt(): void { try { room?.disconnect(); } catch { /* */ } room = null; btn?.remove(); who?.remove(); btn = null; who = null; audios.forEach((l) => l.forEach((e) => e.remove())); audios.clear(); }

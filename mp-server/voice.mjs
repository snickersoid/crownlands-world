// Голосовой чат мира: выдача токенов LiveKit и управление участниками (Claude 31.10, прототип в песочнице wchat).
// Без зависимостей: JWT HS256 собирается вручную, админский вызов идёт в Twirp-интерфейс LiveKit (RoomService).
// Включается переменными LIVEKIT_KEY, LIVEKIT_SECRET, LIVEKIT_URL_INTERNAL (http://livekit:7880), LIVEKIT_PUBLIC_URL (ws://... или wss://... для клиента).
import crypto from 'crypto';

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
export function initVoice(env = process.env) {
  const KEY = env.LIVEKIT_KEY, SECRET = env.LIVEKIT_SECRET, INTERNAL = env.LIVEKIT_URL_INTERNAL, PUBLIC = env.LIVEKIT_PUBLIC_URL;
  if (!KEY || !SECRET || !INTERNAL || !PUBLIC) return null;
  const sign = (claims, ttl = 3600) => {
    const now = Math.floor(Date.now() / 1000);
    const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64({ iss: KEY, nbf: now - 10, exp: now + ttl, ...claims });
    return h + '.' + p + '.' + crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url');
  };
  const twirp = async (method, body) => {
    const room = body.room;
    const r = await fetch(INTERNAL + '/twirp/livekit.RoomService/' + method, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + sign({ video: { roomAdmin: true, room } }, 60) }, body: JSON.stringify(body) });
    if (!r.ok) console.warn('[voice] ' + method + ' ' + r.status + ' ' + (await r.text()).slice(0, 160));
    return r.ok;
  };
  return {
    url: PUBLIC,
    /** Токен участника: говорить может только с микрофона, данных нет; ttl час (клиент перезапрашивает при отключении). */
    token(room, id, name, meta, canPublish) {
      return sign({ sub: id, name, metadata: JSON.stringify(meta || {}), video: { room, roomJoin: true, canPublish: !!canPublish, canSubscribe: true, canPublishData: false, canPublishSources: ['microphone'] } });
    },
    /** Мьют админом: оставляем в комнате, но публиковать нельзя (трек сразу снимается). */
    mute: (room, id) => twirp('UpdateParticipant', { room, identity: id, permission: { can_subscribe: true, can_publish: false, can_publish_data: false } }),
    unmute: (room, id) => twirp('UpdateParticipant', { room, identity: id, permission: { can_subscribe: true, can_publish: true, can_publish_data: false, can_publish_sources: [2] } }),
    kick: (room, id) => twirp('RemoveParticipant', { room, identity: id }),
  };
}

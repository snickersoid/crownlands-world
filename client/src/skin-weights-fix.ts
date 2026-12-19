import * as pc from 'playcanvas';

// Claude 22.10 (Олег: у Егора, Tecno KJ6 / Mali-G57, конь и лорд «вытянуты в столб до неба», и после перезахода тоже).
// Сверка костей (kind 'skin') показала: матрицы и на процессоре, и в текстуре костей верные. Значит, ломаются веса костей
// в шейдере: они лежат в GLB целыми нормализованными (у коней 16 бит, у героев 8 бит), и если драйвер их не нормализует,
// сумма весов становится 255…65535 — модель раздувается во столько же раз от точки у ног. Делим веса на их сумму,
// но только когда она явно больше 1: на исправных телефонах шейдер считает ровно как раньше.
export function installSkinWeightsFix(app: pc.AppBase): void {
  try {
    const chunks = (pc as any).ShaderChunks?.get(app.graphicsDevice, 'glsl');
    const src = chunks?.get('skinVS') as string | undefined;
    const head = 'mat4 getSkinMatrix(const in vec4 indicesFloat, const in vec4 weights) {';
    if (!src || !src.includes(head)) return;
    chunks.set('skinVS', src.replace(head,
      'mat4 getSkinMatrix(const in vec4 indicesFloat, const in vec4 weightsIn) {\n' +
      '\tfloat wsum = dot(weightsIn, vec4(1.0));\n' +
      '\tvec4 weights = wsum > 1.5 ? weightsIn / wsum : weightsIn;'));
  } catch { /* */ }
}

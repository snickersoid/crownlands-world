// Одноразовый скрипт: запекает анимации Rig_Medium_General + Rig_Medium_MovementBasic
// напрямую в knight.glb, чтобы animation tracks ссылались на bones того же glTF (правильные paths).
//
// Запуск:
//   node tools/bake-knight-anims.mjs
//
// Источники (должны существовать перед запуском):
//   client/public/assets/models/knight.glb              — модель из KayKit Adventurers
//   client/public/assets/models/character-animations.glb — Rig_Medium_General
//   client/public/assets/models/character-movement.glb   — Rig_Medium_MovementBasic
//
// Результат:
//   client/public/assets/models/knight.glb перезаписывается со всеми анимациями встроенными.

import { NodeIO } from '@gltf-transform/core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODELS_DIR = path.resolve(__dirname, '..', 'public', 'assets', 'models');
const SOURCES_DIR = path.resolve(__dirname, 'source-anims');

const KNIGHT_PATH = path.join(MODELS_DIR, 'knight.glb');
const ANIMS_PATHS = [
  path.join(SOURCES_DIR, 'character-animations.glb'),
  path.join(SOURCES_DIR, 'character-movement.glb'),
];
const OUT_PATH = KNIGHT_PATH;

async function main() {
  const io = new NodeIO();

  console.log('[bake] reading knight.glb...');
  const knightDoc = await io.read(KNIGHT_PATH);

  // map бонов в knight по имени — мы будем перевешивать channel.targetNode на эти node'ы
  const knightNodesByName = new Map();
  for (const node of knightDoc.getRoot().listNodes()) {
    const name = node.getName();
    if (name) knightNodesByName.set(name, node);
  }
  console.log(`[bake] knight has ${knightNodesByName.size} named nodes`);

  let totalAnimsAdded = 0;
  let totalChannelsRetargeted = 0;
  let totalChannelsSkipped = 0;

  for (const animPath of ANIMS_PATHS) {
    console.log(`[bake] reading ${path.basename(animPath)}...`);
    const animDoc = await io.read(animPath);

    for (const srcAnim of animDoc.getRoot().listAnimations()) {
      const dstAnim = knightDoc.createAnimation(srcAnim.getName());

      // переносим samplers (input/output accessors с их временами и значениями)
      const samplerMap = new Map();
      for (const srcSampler of srcAnim.listSamplers()) {
        const srcIn = srcSampler.getInput();
        const srcOut = srcSampler.getOutput();
        if (!srcIn || !srcOut) continue;

        const dstIn = knightDoc.createAccessor(srcIn.getName() ?? '')
          .setArray(srcIn.getArray().slice())
          .setType(srcIn.getType());
        const dstOut = knightDoc.createAccessor(srcOut.getName() ?? '')
          .setArray(srcOut.getArray().slice())
          .setType(srcOut.getType());

        const dstSampler = knightDoc.createAnimationSampler()
          .setInput(dstIn)
          .setOutput(dstOut)
          .setInterpolation(srcSampler.getInterpolation());

        dstAnim.addSampler(dstSampler);
        samplerMap.set(srcSampler, dstSampler);
      }

      // переносим channels с переадресацией target node по имени
      for (const srcChannel of srcAnim.listChannels()) {
        const srcTarget = srcChannel.getTargetNode();
        if (!srcTarget) {
          totalChannelsSkipped++;
          continue;
        }
        const targetName = srcTarget.getName();
        const dstTarget = targetName ? knightNodesByName.get(targetName) : null;
        if (!dstTarget) {
          totalChannelsSkipped++;
          continue;
        }
        const dstSampler = samplerMap.get(srcChannel.getSampler());
        if (!dstSampler) {
          totalChannelsSkipped++;
          continue;
        }
        const dstChannel = knightDoc.createAnimationChannel()
          .setTargetNode(dstTarget)
          .setTargetPath(srcChannel.getTargetPath())
          .setSampler(dstSampler);
        dstAnim.addChannel(dstChannel);
        totalChannelsRetargeted++;
      }

      totalAnimsAdded++;
      console.log(`[bake]   + animation: ${srcAnim.getName()}`);
    }
  }

  console.log(`[bake] writing ${path.basename(OUT_PATH)} (added ${totalAnimsAdded} animations, ${totalChannelsRetargeted} channels retargeted, ${totalChannelsSkipped} skipped)`);
  await io.write(OUT_PATH, knightDoc);
  console.log('[bake] done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

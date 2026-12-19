import re, shutil, sys
TS = '20261013-1510-icons'
def patch(path, edits):
    s = open(path, encoding='utf8').read(); shutil.copy2(path, f'{path}.bak-ap-{TS}')
    for old, new in edits:
        if s.count(old) != 1: sys.exit(f'{path}: expected 1 match, got {s.count(old)} for: {old[:70]}')
        s = s.replace(old, new)
    open(path, 'w', encoding='utf8').write(s); print('ok', path)

E = 'assets/icons/empire/'
# --- index.html: название и мельница вместо колёсика
patch('client/index.html', [
 ('<title>Crownville Survivors</title>', '<title>Crownville Lands</title>'),
 ('<div class="pl-title">CROWNVILLE<br /><span>SURVIVORS</span></div>\n      <div class="pl-spinner"></div>',
  '<div class="pl-title">CROWNVILLE<br /><span>LANDS</span></div>\n      <div class="pl-mill"><img class="pl-mill-b" src="assets/icons/empire/mill-body.webp" alt="" /><div class="pl-mill-w"><img src="assets/icons/empire/mill-blades.webp" alt="" /></div></div>'),
 ('<h2>CROWNVILLE SURVIVORS</h2>', '<h2>CROWNVILLE LANDS</h2>'),
 ('      @keyframes pl-spin { to { transform: rotate(360deg); } }',
  '''      @keyframes pl-spin { to { transform: rotate(360deg); } }
      /* Олег 13.10 (12): вместо колёсика мельница из игры, лопасти крутятся; экран загрузки в стиле «Ампир». */
      #preloader { background: radial-gradient(circle at 50% 40%, #3a2a16 0%, #130e08 72%); }
      #preloader .pl-title { font-family: Georgia, 'Times New Roman', serif; color: #f4dc92; text-shadow: 0 2px 14px rgba(0, 0, 0, 0.7); }
      #preloader .pl-title span { color: #c9a24a; }
      #preloader .pl-text { color: #cdbb94; opacity: 1; }
      #preloader .pl-mill { position: relative; width: 152px; height: 172px; flex: none; }
      #preloader .pl-mill-b { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
      #preloader .pl-mill-w { position: absolute; left: 50%; top: 41.9%; width: 140px; height: 140px; margin: -70px 0 0 -70px; transform: scaleX(0.86); }
      #preloader .pl-mill-w img { display: block; width: 100%; height: 100%; animation: pl-spin 4s linear infinite; }'''),
])

# --- kingdoms.ts
fb = lambda sel, k: f"  #kg-ov {sel}.kg-fb{{background-image:url({E}{k}.webp)!important}}\n"
css = '''
  /* Олег 13.10 (12): кнопки веера и корона — золотые рельефы «Ампир» (assets/icons/empire, нарисованы Gemini) вместо эмодзи.
     Эмодзи в разметке остались (их меняет код), они спрятаны нулевым кеглем; вернуть прежний вид: убрать этот блок. */
  #kg-ov button.kg-fb{background:#1c140b center/cover no-repeat!important;border:2px solid #c9a24a!important;font-size:0!important;
    box-shadow:0 0 0 2px rgba(16,11,6,.92),0 0 0 3px rgba(244,220,146,.5),0 4px 10px rgba(0,0,0,.6)}
  #kg-ov button.kg-fb>img,#kg-ov button.kg-fb .nl-fan-i{display:none!important}
  #kg-ov button.kg-fb .nl-fan-n,#kg-ov button.kg-fb:not(.nl-fan-b):not(.kg-daynight)::after,#kg-ov button.kg-fb.kg-daynight b{color:#ffeebd}
  #kg-ov #kg-nl-btn{background:#1c140b url(''' + E + '''crown.webp) center/cover no-repeat;border:2px solid #c9a24a;font-size:0;
    box-shadow:0 0 0 2px rgba(16,11,6,.92),0 0 0 3px rgba(244,220,146,.5),0 3px 9px rgba(0,0,0,.6)}
'''
for sel, k in [('#kg-map-btn','map'),('#kg-inv-btn','inv'),('#kg-hero-btn','hero'),('#kg-horse-btn','horse'),('#kg-models','models'),('#kg-noob-btn','quest'),
               ('#kg-isle-btn','isle'),('#kg-isle-btn[data-st="to_main"]','sail'),('#kg-kagun-btn','skull'),('#kg-kagun-btn[data-st="to_home"]','models'),
               ('#kg-cave-btn','cave'),('#kg-cave-btn[data-st="exit"]','door'),('#kg-daynight','daynight'),('#kg-daynight[data-m="day"]','sun'),('#kg-daynight[data-m="night"]','moon'),
               ('#kg-gear','gear')]:
    css += fb(sel, k)
for k in ['build','people','home','land','market','army','fleet','era','perks','log']:
    css += fb(f'.nl-fan-b[data-t="{k}"]', k)
tail = "  #kg-ov .kg-cimg,#kg-ov .kg-cemoji{background:rgba(0,0,0,.3);border-radius:6px;box-shadow:inset 0 0 0 1px rgba(201,162,74,.3)}`;"
patch('client/src/kingdoms.ts', [
 (tail, tail[:-2] + css.rstrip('\n') + '`;'),
 ("    dnBtn.innerHTML = `${m === 'day'", "    dnBtn.dataset.m = m;\n    dnBtn.innerHTML = `${m === 'day'"),
 ("      isleBtn.textContent = st === 'to_main' ? '⛵' : '🏝';", "      isleBtn.textContent = st === 'to_main' ? '⛵' : '🏝'; isleBtn.dataset.st = st;"),
 ("      kagunBtn.textContent = st === 'to_home' ? '🏰' : '☠️';", "      kagunBtn.textContent = st === 'to_home' ? '🏰' : '☠️'; kagunBtn.dataset.st = st;"),
 ("      caveBtn.textContent = st === 'exit' ? '🚪' : '🕳️';", "      caveBtn.textContent = st === 'exit' ? '🚪' : '🕳️'; caveBtn.dataset.st = st;"),
])

# --- new-lands.ts: вкладки панели
old_tabs = """const TABS: [string, string][] = [['home', '🏛️ Обзор'], ['land', '🗺️ Земля'], ['build', '🏗️ Стройка'], ['people', '👷 Люди'], ['market', '⚖️ Рынок'],
  ['army', '⚔️ Армия'], ['fleet', '⚓ Флот'], ['era', SCROLL_IMG + ' Эпохи'], ['perks', '💎 Удобства'], ['log', '📖 Журнал']];"""
new_tabs = """// Олег 13.10 (12): значки вкладок — золотые рельефы «Ампир» вместо эмодзи.
const EI = (k: string): string => `<img class="nl-ei" src="assets/icons/empire/${k}.webp" alt="" draggable="false">`;
const TABS: [string, string][] = [['home', EI('home') + 'Обзор'], ['land', EI('land') + 'Земля'], ['build', EI('build') + 'Стройка'], ['people', EI('people') + 'Люди'], ['market', EI('market') + 'Рынок'],
  ['army', EI('army') + 'Армия'], ['fleet', EI('fleet') + 'Флот'], ['era', EI('era') + 'Эпохи'], ['perks', EI('perks') + 'Удобства'], ['log', EI('log') + 'Журнал']];"""
old_css = "  #nl-root .nl-foot{padding-bottom:10px}\n"
patch('client/src/new-lands.ts', [
 (old_tabs, new_tabs),
 (old_css, old_css + "  #nl-root .nl-tabs button{display:inline-flex;align-items:center;gap:6px;padding:5px 11px 5px 5px;font-family:Georgia,'Times New Roman',serif}\n"
  "  #nl-root .nl-ei{width:26px;height:26px;border-radius:50%;flex:none;box-shadow:0 0 0 1px #c9a24a;pointer-events:none;-webkit-user-drag:none}\n"),
])

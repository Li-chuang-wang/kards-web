const fs=require('fs');
const D=__dirname;
const css=fs.readFileSync(D+'/style.css','utf8');
const body=fs.readFileSync(D+'/body.html','utf8');
const audio=fs.readFileSync(D+'/audio.js','utf8');
const ui=fs.readFileSync(D+'/ui.js','utf8');
const engine=fs.readFileSync(D+'/engine_full.js','utf8');
const cards=fs.readFileSync(D+'/game_cards.json','utf8');
const decks=fs.readFileSync(D+'/game_decks.json','utf8');
const zh=fs.readFileSync(D+'/zh.json','utf8');
const html='<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KARDS · 1939 二战战术卡牌</title><style>'+css+'</style></head><body>'+body
+'<script>var KARDS_DATA={cards:'+cards+',decks:'+decks+',zh:'+zh+'};</script>'
+'<script>'+engine+'</script>'
+'<script>'+audio+'</script>'
+'<script>'+ui+'</script></body></html>';
fs.writeFileSync(D+'/KARDS.html',html);
fs.writeFileSync(D+'/index.html',html);
fs.writeFileSync(D+'/_chk_engine.js',engine);
fs.writeFileSync(D+'/_chk_ui.js',ui);
JSON.parse(cards);JSON.parse(decks);JSON.parse(zh);
console.log('BUILT_BYTES',html.length);

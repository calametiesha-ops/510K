import { analyze, canBeat, legalPlays, roundScore, chooseComputerPlay, RANKS, VALUE } from '../game-engine.js';
const rooms = new Map();
const suits = ['♠','♥','♦','♣'];
const page = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>510K 联机牌桌</title><style>
:root{font-family:Inter,system-ui,sans-serif;color:#f6f3e9;background:#081c18}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 50% 10%,#1d5b48,#081c18 65%);min-height:100vh}main{max-width:1100px;margin:auto;padding:28px 18px}.top{display:flex;justify-content:space-between;align-items:center}.brand{font-size:38px;font-weight:900;letter-spacing:.12em}.muted{color:#9fbaae}.panel{background:#123c30cc;border:1px solid #4e826b;border-radius:20px;padding:22px;box-shadow:0 16px 45px #0005}.grid{display:grid;grid-template-columns:1.6fr 1fr;gap:18px}.table{min-height:430px;border-radius:24px;background:radial-gradient(circle,#1c7658,#0d432f);padding:18px;display:flex;flex-direction:column;gap:18px}.players{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.player{border:1px solid #5b9479;border-radius:12px;padding:10px;background:#0a3027}.player.active{outline:2px solid #f3c85b}.hand{display:flex;flex-wrap:wrap;gap:8px;min-height:120px}.card{width:54px;height:78px;background:#faf7ef;color:#10251d;border-radius:10px;border:2px solid #d7ceb8;font-size:20px;font-weight:800;cursor:pointer}.card.red{color:#a73535}.card.sel{transform:translateY(-9px);border-color:#f3c85b;box-shadow:0 8px 16px #0006}.actions{display:flex;gap:10px;flex-wrap:wrap}button,input{font:inherit;border-radius:10px;padding:11px 14px;border:1px solid #6f9c87}button{cursor:pointer;background:#f3c85b;color:#172015;font-weight:800}button.secondary{background:#1b4f40;color:#f6f3e9}button:disabled{opacity:.4;cursor:not-allowed}input{background:#f6f3e9;color:#15251e}.score{font-size:16px;line-height:1.8}.hidden{display:none}.notice{min-height:26px;color:#f3c85b}@media(max-width:800px){.grid{grid-template-columns:1fr}.players{grid-template-columns:repeat(2,1fr)}}
.players{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-areas:". north ." "west center east" ". south .";gap:10px;align-items:center;border:1px solid #5b9479;border-radius:32px;background:#0c4434;padding:14px}.seat-0{grid-area:south}.seat-1{grid-area:east}.seat-2{grid-area:north}.seat-3{grid-area:west}.table-center{grid-area:center;text-align:center;min-height:84px;display:grid;align-content:center;gap:6px;overflow-wrap:anywhere}.player{min-width:0;overflow-wrap:anywhere}.player-score{display:block;color:#f6e4a8;font-variant-numeric:tabular-nums}.played-cards{color:#fff;font-size:16px;font-weight:700}.hand,.table>.actions{justify-content:center}@media(max-width:480px){.table{padding:10px}.players{gap:5px;padding:7px;border-radius:20px}.player{font-size:12px;padding:6px}.table-center{font-size:12px}.card{width:41px;height:61px;font-size:16px;padding:4px}}
</style></head><body><main><div class="top"><div><div class="brand">510K</div><div class="muted">单机与四人联机 · 多局累计积分</div></div><div id="roomBadge" class="muted"></div></div><section id="lobby" class="panel" style="margin-top:18px"><h2>选择模式</h2><div class="actions"><button id="solo" class="secondary" disabled>单机模式</button><button id="online">联机模式</button></div><h2>加入牌桌</h2><div class="actions"><input id="name" placeholder="你的昵称" maxlength="12"><button id="create" disabled>创建房间</button><input id="code" placeholder="房间码" maxlength="6"><button id="join" class="secondary" disabled>加入房间</button></div><p id="nameHint" class="muted">请先输入昵称</p><p class="muted">房主创建房间后，把房间码发给其他玩家。四人到齐后开始第一局。</p></section><section id="game" class="hidden" style="margin-top:18px"><div class="grid"><div class="table"><div id="players" class="players"></div><div id="notice" class="notice"></div><div id="hand" class="hand"></div><div class="actions"><button id="play">出牌</button><button id="pass" class="secondary">不出</button><button id="start" class="secondary">开始本局</button><button id="next" class="secondary">下一局</button></div></div><aside class="panel"><h3>累计积分</h3><div id="scores" class="score"></div><hr><div class="muted">牌型：单牌、对子、三张、普通5·10·K、同花5·10·K、四张炸弹。能接牌时必须出牌，只有完全接不上才可不出。</div></aside></div></section></main><script>
let room=null,code='',pid='',acting=false;const $=id=>document.getElementById(id);function show(id,on){$(id).classList.toggle('hidden',!on)}async function api(path,body){const r=await fetch(path,{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw Error(d.error||'请求失败');return d}
function escapeName(name){const node=document.createElement('span');node.textContent=name;return node.innerHTML}
function render(){if(!room)return;const selection=new Set(selected());show('lobby',false);show('game',true);$('roomBadge').textContent=room.solo?'单机模式':'房间 '+room.code; const playerAt=seat=>room.players.find(p=>p.seat===seat);
const leader=room.lastPlay&&playerAt(room.lastPlay.seat);
const turn=playerAt(room.turnSeat);
const heading=leader?escapeName(leader.name)+' 出牌':turn?escapeName(turn.name)+' 领出':'';
const played=leader?room.lastPlay.cards.map(c=>c.rank+c.suit).join(' '):'';
$('players').innerHTML=Array.from({length:4},(_,offset)=>{
  const p=playerAt((room.me.seat+offset)%4);
  const label=p?escapeName(p.name):'空位';
  const status=p?.finishedRank?'第'+p.finishedRank+'名':p&&p.seat===room.turnSeat?(room.solo&&p.seat!==0?'思考中':'行动中'):p?.passed?'不出':'';
  const shown=p?.playedCards.map(c=>c.rank+c.suit).join(' ')||'';
  return '<div class="player seat-'+offset+(p&&p.seat===room.turnSeat?' active':'')+'"><b>'+label+'</b>'+
    (status?'<div class="muted">'+status+'</div>':'')+
    (p?'<span class="player-score">本局 '+p.currentScore+' 分</span>':'')+
    (shown?'<div class="played-cards">'+shown+'</div>':'')+'</div>';
}).join('')+'<div class="table-center"><strong>'+heading+'</strong><div class="played-cards">'+played+'</div>'+
  (room.phase==='playing'?'<div class="muted">桌上待收 '+room.pendingPoints+' 分</div>':'')+'</div>';
$('scores').innerHTML=room.players.map(p=>escapeName(p.name)+'：'+p.totalScore+' 分').join('<br>');
$('notice').textContent=room.phase==='lobby'?'等待四人到齐':room.phase==='roundEnd'?'本局结束，可由房主开始下一局':(room.me.isTurn?'轮到你了':'等待其他玩家');$('hand').innerHTML=(room.me.hand||[]).map(c=>'<button class="card '+(c.suit==='♥'||c.suit==='♦'?'red':'')+'" data-id="'+c.id+'">'+c.rank+'<br>'+c.suit+'</button>').join('');document.querySelectorAll('.card').forEach(b=>{b.classList.toggle('sel',selection.has(b.dataset.id));b.onclick=()=>b.classList.toggle('sel')});$('pass').disabled=!room.me.canPass;$('play').disabled=!room.me.isTurn;$('start').disabled=!(room.me.isHost&&room.players.length===4&&room.phase==='lobby');$('next').disabled=!(room.me.isHost&&room.phase==='roundEnd')}
async function refresh(){if(!code||!pid||acting)return;const previous=room;try{const latest=(await api('/api/rooms/'+code+'?playerId='+pid)).room;if(!acting&&room===previous){room=latest;render()}}catch(e){$('notice').textContent=e.message}}function selected(){return [...document.querySelectorAll('.card.sel')].map(x=>x.dataset.id)}async function act(action){if(acting)return;acting=true;try{room=(await api('/api/rooms/'+code+'/action',{playerId:pid,action,cardIds:selected()})).room;render()}catch(e){$('notice').textContent=e.message}finally{acting=false}}
$('solo').onclick=()=>createRoom(true);$('create').onclick=()=>createRoom(false);async function createRoom(solo){try{const d=await api('/api/rooms',{solo,name:$('name').value.trim()});code=d.room.code;pid=d.playerId;room=d.room;if(solo){clearInterval(refreshTimer);refreshTimer=setInterval(refresh,250)}render()}catch(e){alert(e.message)}}$('join').onclick=async()=>{try{const d=await api('/api/rooms/'+$('code').value.trim().toUpperCase()+'/join',{name:$('name').value.trim()});code=d.room.code;pid=d.playerId;room=d.room;render()}catch(e){alert(e.message)}};$('play').onclick=()=>act('play');$('pass').onclick=()=>act('pass');$('start').onclick=()=>act('start');$('next').onclick=()=>act('next');function updateName(){const empty=!$('name').value.trim();for(const id of ['solo','create','join'])$(id).disabled=empty;show('nameHint',empty)}$('name').addEventListener('input',updateName);updateName();let refreshTimer=setInterval(refresh,750);
</script></body></html>`;
const ok=(x)=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json; charset=utf-8'}});const err=(m,s=400)=>new Response(JSON.stringify({error:m}),{status:s,headers:{'content-type':'application/json'}});const id=()=>crypto.randomUUID();const code=()=>Math.random().toString(36).slice(2,8).toUpperCase();
function deck(){return RANKS.flatMap(r=>suits.map(s=>({id:r+'-'+s,rank:r,suit:s})))}function shuffle(a){for(let i=a.length-1;i;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}

function makePlayer(name, seat) {
  return { id: id(), seat, name,
    hand: [], totalScore: 0, captured: 0, finishedRank: null, playedCards: [], passed: false };
}

function canPass(room, player) {
  return room.phase === 'playing' && room.turnSeat === player.seat &&
    !!room.lastPlay && !legalPlays(player.hand, room.lastPlay.pattern).length;
}

function view(room, player) {
  const { code, phase, round, turnSeat, lastPlay, players, solo } = room;
  return { code, phase, round, turnSeat, lastPlay, solo, pendingPoints: room.pot ?? 0,
    players: players.map(({ seat, name, totalScore, captured, finishedRank, playedCards, passed }) =>
      ({ seat, name, totalScore, captured, finishedRank, playedCards, passed,
        currentScore: finishedRank ? roundScore(finishedRank, captured) : captured })),
    me: { seat: player.seat, hand: player.hand, isHost: room.hostId === player.id,
      isTurn: phase === 'playing' && turnSeat === player.seat, canPass: canPass(room, player) }
  };
}

function nextSeat(room, seat) {
  for (let offset = 1; offset <= 4; offset += 1) {
    const candidate = (seat + offset) % 4;
    if (!room.players[candidate].finishedRank) return candidate;
  }
}

function countPoints(cards) {
  const points = { '5': 5, '10': 10, K: 10 };
  return cards.reduce((total, card) => total + (points[card.rank] || 0), 0);
}

function collect(room) {
  room.players[room.lastPlay.seat].captured += room.pot;
  room.pot = 0;
}

async function fetcher(request) {
  const url = new URL(request.url);
  if (url.pathname === '/') return new Response(page, { headers: { 'content-type': 'text/html;charset=utf-8' } });
  const creating = url.pathname === '/api/rooms';
  const route = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)(?:\/(join|action))?$/);
  if (!creating && !route) return err('未找到', 404);
  const room = route && rooms.get(route[1]);
  if (route && !room) return err('房间不存在', 404);
  if (room && !route[2] && request.method === 'GET') {
    const player = room.players.find(p => p.id === url.searchParams.get('playerId'));
    return player ? ok({ room: view(room, player) }) : err('玩家不存在', 403);
  }
  if (request.method !== 'POST' || (!creating && !route[2])) return err('请求方法不支持', 405);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return err('请求格式错误');
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 40) : '';
  if ((creating || route[2] === 'join') && !name) return err('请先输入昵称');
  if (creating) {
    const host = makePlayer(name, 0);
    let roomCode = code();
    while (!roomCode || rooms.has(roomCode)) roomCode = code();
    const created = { code: roomCode, phase: 'lobby', round: 0, hostId: host.id,
      players: [host], turnSeat: null, lastPlay: null, solo: body.solo === true };
    if (created.solo) {
      for (let seat = 1; seat < 4; seat += 1) created.players.push(makePlayer('电脑 ' + seat, seat));
      deal(created);
      scheduleComputer(created);
    }
    rooms.set(roomCode, created);
    return ok({ room: view(created, host), playerId: host.id });
  }
  if (route[2] === 'join') {
    if (room.phase !== 'lobby' || room.players.length >= 4) return err('房间已满或已开局');
    const player = makePlayer(name, room.players.length);
    room.players.push(player);
    return ok({ room: view(room, player), playerId: player.id });
  }
  const current = room.players.find(p => p.id === body.playerId);
  if (!current) return err('无权操作', 403);
  const response = applyAction(room, current, body);
  if (!room.solo || !response.ok) return response;
  scheduleComputer(room);
  return ok({ room: view(room, current) });
}

function deal(room) {
  const cards = shuffle(deck());
  room.players.forEach((p, seat) => {
    p.hand = cards.slice(seat * 13, seat * 13 + 13)
      .sort((a, b) => VALUE.get(a.rank) - VALUE.get(b.rank) || suits.indexOf(a.suit) - suits.indexOf(b.suit));
    p.finishedRank = null;
    p.captured = 0;
    p.playedCards = [];
    p.passed = false;
  });
  Object.assign(room, { phase: 'playing', round: room.round + 1, lastPlay: null,
    pot: 0, passes: 0, finished: 0, requiredLeadCard: '3-♠',
    turnSeat: room.players.findIndex(p => p.hand.some(card => card.id === '3-♠')) });
}

function scheduleComputer(room) {
  if (room.phase !== 'playing' || room.turnSeat === 0 || room.computerTimer) return;
  room.computerTimer = setTimeout(() => {
    room.computerTimer = null;
    const computer = room.players[room.turnSeat];
    const play = chooseComputerPlay(computer.hand, room.lastPlay?.pattern, room.requiredLeadCard);
    const action = play ? { action: 'play', cardIds: play.cards.map(card => card.id) } : { action: 'pass' };
    const response = applyAction(room, computer, action);
    if (response.ok) scheduleComputer(room);
  }, 2500);
  room.computerTimer.unref?.();
}

function applyAction(room, current, body) {
  if (body.action === 'start' || body.action === 'next') {
    const phase = body.action === 'start' ? 'lobby' : 'roundEnd';
    if (room.hostId !== current.id || room.phase !== phase || room.players.length !== 4) return err('当前不能开局');
    deal(room);
    return ok({ room: view(room, current) });
  }
  if (room.phase !== 'playing' || room.turnSeat !== current.seat) return err('还没轮到你');
  if (body.action === 'pass') {
    if (!canPass(room, current)) return err('当前必须出牌');
    current.passed = true;
    room.passes += 1;
    const leader = room.players[room.lastPlay.seat];
    const opponents = 4 - room.finished - (leader.finishedRank ? 0 : 1);
    room.turnSeat = nextSeat(room, current.seat);
    if (room.passes === opponents) {
      collect(room);
      room.turnSeat = leader.finishedRank ? nextSeat(room, leader.seat) : leader.seat;
      room.lastPlay = null;
      room.passes = 0;
      room.players.forEach(p => { p.playedCards = []; p.passed = false; });
    }
    return ok({ room: view(room, current) });
  }
  if (body.action !== 'play') return err('未知操作');
  const ids = body.cardIds;
  if (!Array.isArray(ids) || !ids.length || ids.length > 4 || new Set(ids).size !== ids.length) return err('请选择一组不同的牌');
  const cards = ids.map(id => current.hand.find(card => card.id === id));
  if (cards.some(card => !card)) return err('牌不属于你');
  if (room.requiredLeadCard && !ids.includes(room.requiredLeadCard)) return err('首手必须带黑桃三');
  const pattern = analyze(cards);
  if (!canBeat(pattern, room.lastPlay?.pattern)) return err('牌型不合法或接不上上一手');
  current.hand = current.hand.filter(card => !ids.includes(card.id));
  room.requiredLeadCard = null;
  current.playedCards = cards;
  current.passed = false;
  room.lastPlay = { cards, pattern, seat: current.seat };
  room.passes = 0;
  room.pot += countPoints(cards);
  if (!current.hand.length) current.finishedRank = ++room.finished;
  if (room.finished === 3) {
    collect(room);
    const last = room.players.find(p => !p.finishedRank);
    last.finishedRank = 4;
    last.captured += countPoints(last.hand);
    room.players.forEach(p => { p.totalScore += roundScore(p.finishedRank, p.captured); });
    room.phase = 'roundEnd';
    room.turnSeat = null;
  } else {
    room.turnSeat = nextSeat(room, current.seat);
  }
  return ok({ room: view(room, current) });
}

export default { fetch: fetcher };

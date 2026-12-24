<script setup>
const s = useAdmin()
const st = computed(() => s.status || { worlds: [], players: 0, bots: 0, tps: 0, cpu: 0, rss: 0, heap: 0, tickMs: 0, loopLagMs: 0, uptime: 0, cores: 0, load: 0 })
const meta = id => s.worlds.find(w => w.id === id) || {}
const maint = computed(() => !!(s.status && s.status.maintenance))

const games = computed(() => st.value.worlds.filter(w => w.game))
const active = computed(() => games.value.filter(w => w.humans || w.game.state === 'play').sort((a, b) => b.humans - a.humans))
const idle = computed(() => games.value.filter(w => !active.value.includes(w)))
const PAL = ['#c6f36b', '#7cc4ff', '#a78bfa', '#ffc266', '#ff8f80', '#f472b6', '#2dd4bf', '#94a3b8']
const donut = computed(() => {
  const by = {}
  for (const w of st.value.worlds) { const m = meta(w.id).mode || 'other'; by[m] = (by[m] || 0) + (w.humans || 0) + (w.liveBots || 0) }
  return Object.entries(by).filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]).map(([m, v], i) => ({ label: GAME_TITLE[m] || m, value: v, color: PAL[i % PAL.length] }))
})
const feed = computed(() => [...s.logs].slice(-14).reverse())

const backupAll = act(async () => { const w = st.value.worlds[0]; if (w) { await api('POST', `/worlds/${w.id}/backup`); toast('Backup of ' + (meta(w.id).name || w.id) + ' created') } })
const toggleMaint = act(async () => {
  const on = !maint.value
  if (on && !(await confirmBox('Enable maintenance?', 'Everyone who is not an operator will be kicked and new joins are blocked.', true, 'Enable'))) return
  await api('PATCH', '/security', { maintenance: { on } }); toast('Maintenance ' + (on ? 'on - everyone but operators was kicked' : 'off'))
})
const slots = computed(() => st.value.worlds.reduce((n, w) => n + (meta(w.id).maxPlayers || 0), 0))
// only things the server really reports
const attention = computed(() => {
  const list = []
  if (maint.value) list.push({ tag: 'Maintenance', cls: 'warn', text: 'New players cannot join.' })
  if (st.value.tps && st.value.tps < 19) list.push({ tag: 'Slow', cls: 'bad', text: `The server is at ${st.value.tps} ticks a second. Reduce bots or close games.` })
  const bad = s.logs.filter(e => (e.level === 'warn' || e.level === 'error') && Date.now() - e.at < 3600000)
  if (bad.length) list.push({ tag: 'Warnings', cls: 'warn', text: `${plural(bad.length, 'warning')} in the last hour. Latest: ${bad[bad.length - 1].msg}` })
  return list
})
const lvl = e => e.level === 'error' ? 'error' : e.level === 'warn' ? 'warn' : ''
</script>
<template>
  <div class="rise">
    <section class="grid g4">
      <div class="card kpi"><span class="mut sm">Players online</span><b class="num">{{ st.players }}</b><Blocks :value="st.players" :max="slots" label="Share of player slots in use" /><small class="mut">of {{ slots }} slots<template v-if="st.bots"> · {{ plural(st.bots, 'bot') }}</template></small></div>
      <div class="card kpi"><span class="mut sm">Tick rate</span><b class="num" :class="{ bad: st.tps < 19 }">{{ st.tps }}</b><Blocks :value="st.tps" :max="20" label="Ticks per second out of 20" /><small class="mut">tick {{ (st.tickMs || 0).toFixed(2) }} ms · lag {{ st.loopLagMs || 0 }} ms</small></div>
      <div class="card kpi"><span class="mut sm">Processor</span><b class="num">{{ st.cpu || 0 }}<u>%</u></b><Blocks :value="st.cpu" :max="100" color="#7cc4ff" label="Processor use" /><small class="mut">load {{ (st.load || 0).toFixed(2) }} · {{ st.cores }} cores</small></div>
      <div class="card kpi"><span class="mut sm">Memory</span><b class="num">{{ fmtMB(st.rss || 0) }}</b><Blocks :value="st.heap" :max="st.rss" color="#ffc266" label="Heap share of memory" /><small class="mut">heap {{ fmtMB(st.heap || 0) }} · up {{ fmtUp(st.uptime) }}</small></div>
    </section>

    <section class="grid g-main">
      <div class="card"><div class="card-h"><h3>Players</h3><span class="sub">people and bots, last 3 min</span></div><AreaChart :series="[{ label: 'Humans', color: '#c6f36b', data: s.hist.players }, { label: 'Bots', color: '#7cc4ff', data: s.hist.bots, fill: false }]" :min-max="4" /></div>
      <div class="card">
        <div class="card-h"><h3>Needs attention</h3></div>
        <p v-for="a in attention" :key="a.tag" class="att"><span class="pill" :class="a.cls"><i />{{ a.tag }}</span> {{ a.text }}</p>
        <p v-if="!attention.length" class="att mut">Nothing right now.</p>
        <div class="row wrap">
          <button class="btn" type="button" @click="backupAll"><Icon name="db" />Back up</button>
          <button class="btn" type="button" :class="{ warn: !maint }" @click="toggleMaint"><Icon name="wrench" />{{ maint ? 'End maintenance' : 'Maintenance' }}</button>
        </div>
      </div>
    </section>

    <section class="card"><div class="card-h"><h3>Capacity</h3><span class="sub">rooms and bots grow and shrink with what the server has left</span><NuxtLink to="/bots" class="btn sm ghost push">Bots →</NuxtLink></div><CapacityBar /></section>

    <section class="card">
      <div class="card-h"><h3>Live games</h3><span class="sub">{{ active.filter(w => w.humans).length ? plural(active.filter(w => w.humans).length, 'game') + ' with players' : 'nobody playing right now' }}</span><NuxtLink to="/games" class="btn sm ghost push">All games →</NuxtLink></div>
      <div class="lg">
        <NuxtLink v-for="w in active" :key="w.id" to="/games" class="tile" :class="{ hot: w.humans }">
          <div class="row between"><b>{{ meta(w.id).name || w.id }}</b><span class="pill" :class="gameState(w).cls"><i />{{ gameState(w).label }}</span></div>
          <div class="mut sm">{{ GAME_TITLE[meta(w.id).mode] || meta(w.id).mode }}</div>
          <div class="row sm between" style="margin-top:10px"><span><b class="num">{{ w.humans }}</b> <span class="mut">{{ w.humans === 1 ? 'player' : 'players' }}</span><template v-if="w.liveBots"> · <b class="num">{{ w.liveBots }}</b> <span class="mut">bots</span></template></span><span v-if="gameState(w).time" class="mono">{{ gameState(w).time }}</span></div>
          <div v-if="w.game?.top?.k" class="xs mut" style="margin-top:8px">Leading <b style="color:var(--amb)">{{ w.game.top.name }}</b> · {{ w.game.top.k }}</div>
        </NuxtLink>
        <div v-if="!active.length" class="empty" style="grid-column:1/-1"><b>All quiet</b>Games start automatically when a player joins; bots fill the rest.</div>
      </div>
      <div v-if="idle.length" class="chips idle"><span class="mut xs">{{ plural(idle.length, 'idle game') }}</span><NuxtLink v-for="w in idle" :key="w.id" to="/games" class="chip" :title="GAME_TITLE[meta(w.id).mode]">{{ meta(w.id).name || w.id }}</NuxtLink></div>
    </section>

    <section class="card">
      <div class="card-h"><h3>By game</h3></div>
        <div class="row gap-lg" v-if="donut.length"><Donut :items="donut" label="active" /><ul class="leg"><li v-for="d in donut" :key="d.label"><i :style="{ background: d.color }" />{{ d.label }}<b class="num">{{ d.value }}</b></li></ul></div>
        <div v-else class="empty"><b>No one in a game</b>Distribution appears when players join.</div>
    </section>

    <section class="grid g-main">
      <div class="card"><div class="card-h"><h3>Server load</h3><span class="sub">tick time and event-loop lag</span></div><AreaChart unit=" ms" :series="[{ label: 'Tick', color: '#7cc4ff', data: s.hist.tick }, { label: 'Loop lag', color: '#ffc266', data: s.hist.lag, fill: false }]" :min-max="5" /></div>
      <div class="card"><div class="card-h"><h3>Network</h3><span class="sub">KB/s</span></div><AreaChart :series="[{ label: 'Out', color: '#c6f36b', data: s.hist.netOut }, { label: 'In', color: '#a78bfa', data: s.hist.netIn, fill: false }]" :min-max="5" /></div>
    </section>

    <section class="card">
      <div class="card-h"><h3>Activity</h3><span class="sub">live server log</span></div>
      <div class="feed"><div v-for="(e, i) in feed" :key="i" class="fl" :class="lvl(e)"><span class="t mono">{{ clock(e.at) }}</span><span>{{ e.msg }}</span></div><div v-if="!feed.length" class="empty">Waiting for events…</div></div>
    </section>
  </div>
</template>
<style scoped>
.rise { display: flex; flex-direction: column; gap: 16px }
.kpi { display: flex; flex-direction: column; gap: 8px } .kpi b { font: 700 40px/1.05 var(--head) } .kpi b u { font-size: 20px; text-decoration: none; color: var(--mut) } .kpi b.bad { color: var(--bad) } .kpi small { font-size: 12px }
.att { margin: 0 0 14px }
.lg { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px }
.tile { display: block; padding: 14px 16px; border-radius: 14px; color: var(--txt); background: linear-gradient(180deg, rgba(255, 255, 255, .04), transparent), var(--s2); border: 1px solid var(--line); transition: transform .15s var(--ease), border-color .15s }
.tile:hover { transform: translateY(-2px); border-color: var(--line2) } .tile.hot { border-color: rgba(198, 243, 107, .35); box-shadow: 0 0 0 1px rgba(198, 243, 107, .1) inset, 0 0 32px -12px rgba(198, 243, 107, .45) }
.idle { margin-top: 14px; align-items: center } .idle .chip { text-decoration: none }
.leg { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; font-size: 13px; flex: 1 } .leg li { display: flex; align-items: center; gap: 9px } .leg i { width: 9px; height: 9px; border-radius: 3px } .leg b { margin-left: auto }
.feed { display: flex; flex-direction: column; max-height: 300px; overflow: auto } .fl { display: flex; gap: 14px; padding: 7px 4px; border-bottom: 1px solid var(--line); font-size: 13px } .fl:last-child { border: 0 } .fl .t { color: var(--dim); font-size: 12px; flex: none } .fl.warn { color: var(--amb) } .fl.error { color: var(--bad) }
</style>

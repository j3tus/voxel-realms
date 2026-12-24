<script setup>
const s = useAdmin()
const pw = ref(''), clock_ = ref(new Date())
onMounted(() => { boot(); setInterval(() => { clock_.value = new Date() }, 1000) })
const areas = [
  { name: 'Live', icon: 'bolt', pages: [['/', 'Overview'], ['/map', 'Live map']] },
  { name: 'Play', icon: 'games', pages: [['/games', 'Games'], ['/bots', 'Bots'], ['/economy', 'Economy']] },
  { name: 'People', icon: 'players', pages: [['/players', 'Players'], ['/chat', 'Chat'], ['/security', 'Security']] },
  { name: 'System', icon: 'gear', pages: [['/console', 'Console'], ['/backups', 'Backups'], ['/settings', 'Settings'], ['/help', 'Help']] },
]
const pages = areas.flatMap(a => a.pages.map(([to, label]) => ({ to, label, area: a.name })))
const route = useRoute(), router = useRouter()
const area = computed(() => areas.find(a => a.pages.some(p => p[0] === route.path)) || areas[0])
const humans = computed(() => s.status ? s.status.players : 0)

// command bar: Ctrl/Cmd+K, type, Enter
const cmd = ref(false), q = ref(''), box = ref(null)
const found = computed(() => pages.filter(p => (p.area + ' ' + p.label).toLowerCase().includes(q.value.trim().toLowerCase())))
const openCmd = async () => { cmd.value = true; q.value = ''; await nextTick(); box.value?.focus() }
const jump = p => { if (!p) return; cmd.value = false; router.push(p.to) }
const onKey = e => { if (!s.authed) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); cmd.value ? (cmd.value = false) : openCmd() } else if (e.key === 'Escape') cmd.value = false }
onMounted(() => addEventListener('keydown', onKey))
onBeforeUnmount(() => removeEventListener('keydown', onKey))

const announce = act(async () => { const t = await promptBox('Announcement', 'Message shown to every player'); if (t) { await api('POST', '/announce', { text: t }); toast('Announcement sent') } })
const saveAll = act(async () => { for (const w of s.status?.worlds || []) await api('POST', `/worlds/${w.id}/save`); toast('All worlds saved') })
</script>
<template>
  <div v-if="s.booting" class="boot"><div class="logo-pulse" /></div>

  <main v-else-if="!s.authed" class="login">
    <form class="login-card" @submit.prevent="signIn(pw)">
      <div class="brand big"><span class="gem" /><div><b>Voxel Realms</b><small>Admin console</small></div></div>
      <div class="field"><label for="pw">Admin password</label><input id="pw" v-model="pw" class="input" type="password" autocomplete="current-password" autofocus placeholder="••••••••••••"></div>
      <p v-if="s.loginErr" class="err" role="alert">{{ s.loginErr }}</p>
      <button class="btn primary" style="height:42px" :disabled="!pw || s.loggingIn">{{ s.loggingIn ? 'Signing in…' : 'Sign in' }}</button>
      <a class="mut xs" href="/" style="text-align:center">← Back to the game</a>
    </form>
  </main>

  <div v-else class="shell">
    <aside class="rail">
      <span class="voxel" aria-hidden="true"><i /><i /><i /><i /></span>
      <nav aria-label="Areas">
        <NuxtLink v-for="a in areas" :key="a.name" :to="a.pages[0][0]" class="area" :class="{ on: a === area }" :aria-current="a === area ? 'true' : undefined">
          <Icon :name="a.icon" :size="22" /><span>{{ a.name }}</span><em v-if="a.name === 'People' && humans" class="badge">{{ humans }}</em>
        </NuxtLink>
      </nav>
      <button class="area out" type="button" @click="signOut"><Icon name="out" :size="20" /><span>Sign out</span></button>
    </aside>
    <main class="main">
      <header class="top">
        <div class="ttl">
          <h1>{{ s.status?.name || 'Voxel Realms' }}</h1>
          <small><span class="dot" :class="s.online ? 'live' : 'off'" />{{ s.online ? 'Connected' : 'Reconnecting…' }} · v{{ s.status?.version || '?' }}</small>
        </div>
        <button class="find" type="button" aria-label="Jump to a page" @click="openCmd"><Icon name="search" :size="15" /><span>Jump to…</span><span class="kbd">Ctrl K</span></button>
        <button class="btn act" type="button" aria-label="Announce" @click="announce"><Icon name="speaker" /><span>Announce</span></button>
        <button class="btn primary act" type="button" aria-label="Save all" @click="saveAll"><Icon name="save" /><span>Save all</span></button>
      </header>
      <nav class="tabs" :aria-label="area.name + ' pages'">
        <NuxtLink v-for="p in area.pages" :key="p[0]" :to="p[0]" class="tab">{{ p[1] }}</NuxtLink>
      </nav>
      <div class="content"><NuxtPage /></div>
    </main>
    <div v-if="cmd" class="veil" @click.self="cmd = false">
      <div class="pal" role="dialog" aria-label="Jump to a page">
        <input ref="box" v-model="q" class="input" placeholder="Type a page name" aria-label="Page name" @keydown.enter="jump(found[0])">
        <button v-for="p in found" :key="p.to" type="button" class="hit" @click="jump(p)"><b>{{ p.label }}</b><span class="mut xs">{{ p.area }}</span></button>
        <p v-if="!found.length" class="mut sm">Nothing matches.</p>
      </div>
    </div>
  </div>
  <DialogHost /><ToastHost />
</template>
<style>
.boot { position: fixed; inset: 0; display: grid; place-items: center } .logo-pulse { width: 46px; height: 46px; border-radius: 14px; background: var(--acc-grad); animation: lp 1.2s ease-in-out infinite; box-shadow: 0 0 50px -6px rgba(198, 243, 107, .6) } @keyframes lp { 50% { transform: scale(.82) rotate(8deg); opacity: .6 } }
.login { min-height: 100vh; display: grid; place-items: center; padding: 20px }
.login-card { width: min(400px, 100%); display: flex; flex-direction: column; gap: 16px; padding: 30px; border-radius: 24px; background: linear-gradient(180deg, rgba(255, 255, 255, .06), transparent 45%), var(--s1); border: 1px solid var(--line2); box-shadow: 0 50px 100px -30px rgba(0, 0, 0, .9), 0 0 80px -30px rgba(198, 243, 107, .3) }
.err { margin: 0; color: var(--bad); font-size: 13px; background: rgba(255, 143, 128, .1); border: 1px solid rgba(255, 143, 128, .25); padding: 9px 12px; border-radius: 10px }
.brand { display: flex; align-items: center; gap: 11px; padding: 4px 8px 18px } .brand b { display: block; font: 700 17px var(--head); letter-spacing: -.01em } .brand small { color: var(--dim); font-size: 12px }
.brand.big { padding: 0 0 8px } .brand.big b { font-size: 22px }
.gem { width: 34px; height: 34px; border-radius: 11px; background: var(--acc-grad); position: relative; box-shadow: 0 8px 24px -8px rgba(198, 243, 107, .7), 0 1px 0 rgba(255, 255, 255, .5) inset; flex: none }
.gem::after { content: ''; position: absolute; inset: 9px; border-radius: 4px; background: #10150f; opacity: .75; transform: rotate(45deg) scale(.7) }
.voxel { display: grid; grid-template-columns: repeat(2, 13px); gap: 3px; justify-content: center; margin-bottom: 14px } .voxel i { height: 13px; border-radius: 3px; background: #4d6b39 } .voxel i:first-child, .voxel i:last-child { background: var(--acc) }
.shell { display: grid; grid-template-columns: 92px minmax(0, 1fr); min-height: 100vh }
.rail { position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; align-items: center; padding: 18px 8px; border-right: 1px solid var(--line) }
.rail nav { display: flex; flex-direction: column; gap: 6px; flex: 1 }
.area { position: relative; width: 72px; min-height: 62px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; border: 0; border-radius: 14px; background: transparent; color: var(--mut); font-size: 11.5px; font-weight: 600 }
.area:hover { color: var(--txt); background: var(--s1) } .area.on { color: var(--acc); background: #212b1b }
.badge { position: absolute; top: 4px; right: 6px; font: 700 10px var(--mono); font-style: normal; padding: 1px 6px; border-radius: 99px; background: var(--acc); color: #10150f }
.main { min-width: 0; padding: 20px clamp(14px, 2.5vw, 32px) 60px }
.top { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 16px }
.ttl { margin-right: auto } .ttl h1 { font-size: 22px } .ttl small { display: flex; align-items: center; gap: 7px; color: var(--mut); font-size: 12.5px }
.find { display: flex; align-items: center; gap: 9px; height: 40px; min-width: 220px; padding: 0 12px; border-radius: 10px; background: var(--s1); border: 1px solid var(--line2); color: var(--mut) } .find .kbd { margin-left: auto }
.tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 18px }
.tab { display: inline-flex; align-items: center; min-height: 36px; padding: 0 16px; border-radius: 99px; border: 1px solid var(--line2); color: var(--txt); font-weight: 600; font-size: 13px }
.tab.router-link-exact-active { background: var(--acc); border-color: var(--acc); color: #10150f }
.content { max-width: 1500px }
.veil { position: fixed; inset: 0; z-index: 80; background: rgba(5, 7, 6, .7); display: flex; justify-content: center; align-items: flex-start; padding: 12vh 16px }
.pal { width: min(520px, 100%); max-height: 70vh; overflow: auto; display: flex; flex-direction: column; gap: 4px; padding: 12px; border-radius: 16px; background: var(--s1); border: 1px solid var(--line2) }
.hit { display: flex; justify-content: space-between; align-items: center; min-height: 40px; padding: 0 12px; border: 0; border-radius: 10px; background: transparent; color: var(--txt) } .hit:hover, .hit:focus-visible { background: var(--s3) }
@media (max-width: 760px) {
  .shell { grid-template-columns: minmax(0, 1fr) } .main { padding: 14px 12px 100px }
  .rail { position: fixed; z-index: 60; top: auto; bottom: 0; left: 0; right: 0; height: auto; flex-direction: row; justify-content: space-around; padding: 6px 6px calc(6px + env(safe-area-inset-bottom)); background: var(--s0); border-right: 0; border-top: 1px solid var(--line) }
  .voxel { display: none } .rail nav { flex: 4; flex-direction: row; justify-content: space-around; gap: 2px } .area { width: 64px; min-height: 54px }
  .top { gap: 8px } .ttl h1 { font-size: 18px } .act { width: 44px; padding: 0 } .act span { display: none }
  .find { min-width: 44px; width: 44px; justify-content: center; padding: 0 } .find span { display: none }
}
</style>

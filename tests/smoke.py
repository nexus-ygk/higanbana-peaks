"""Higanbana Peaks smoke test: headless Chromium (SwiftShader) through Playwright.

  python3 tests/smoke.py [--shots DIR] [--peer-port 9000]

Serves the repo on a local port, opens the game with ?debug=1&fast=3 (game time runs 3x so the slow software renderer
still covers ground), and checks: boot and title, free roam on the bike, instant sport switching by key, a kicker jump
with a spin, a crash with the ragdoll and a rewind, all six sports, an event finished (results, stars, credits, ghost),
the 20-bot mass start, key remapping in Settings, buying gear in Career, the 480p toggle, and an online room between two
browser pages over a local PeerJS server (started on --peer-port if nothing answers there). Saves screenshots and fails
on any console error or page error.
"""
import sys, os, json, time, functools, http.server, socketserver, threading, subprocess, urllib.request, argparse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ap = argparse.ArgumentParser(); ap.add_argument('--shots', default=os.path.join(ROOT, 'shots')); ap.add_argument('--peer-port', type=int, default=9000); ap.add_argument('--fast', default='3'); ap.add_argument('--only', default='')
args = ap.parse_args()
os.makedirs(args.shots, exist_ok=True)
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required']

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT)); srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start(); PORT = srv.server_address[1]

NOPROXY = urllib.request.build_opener(urllib.request.ProxyHandler({}))
def peer_up(port):
    try: return NOPROXY.open('http://127.0.0.1:%d/peerjs/id' % port, timeout=3).status == 200
    except Exception: return False
peer_proc = None
if not peer_up(args.peer_port):
    # needs the 'peer' npm package (npx peerjs); the online check is skipped if it can't start
    try:
        peer_proc = subprocess.Popen(['npx', '--yes', 'peer', '--port', str(args.peer_port), '--path', '/'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(40):
            if args.only in ('', 'online') and peer_up(args.peer_port): break
            time.sleep(0.5)
    except Exception as e: print('could not start a PeerJS server:', e)

results = []; logs_all = []
def check(name, cond, info=''):
    results.append((name, bool(cond), info)); print(('PASS ' if cond else 'FAIL ') + name + ((' :: ' + str(info)) if info else ''), flush=True)

def open_page(browser, query, w=960, h=540):
    ctx = browser.new_context(viewport={'width': w, 'height': h}); pg = ctx.new_page(); logs = []
    pg.on('console', lambda m: logs.append((m.type, m.text))); pg.on('pageerror', lambda e: logs.append(('pageerror', str(e))))
    pg.goto('http://127.0.0.1:%d/index.html%s' % (PORT, query), wait_until='commit', timeout=90000)
    pg.wait_for_function('window.__hp && window.__hp.ready', timeout=120000)
    logs_all.append(logs); return pg, logs

def shot(pg, name): pg.screenshot(path=os.path.join(args.shots, name))
def frames(pg, n=3):  # wait for n rendered frames
    f0 = pg.evaluate('() => __hp.frame'); pg.wait_for_function('(f) => __hp.frame >= f', arg=f0 + n, timeout=60000)

t_start = time.time()
with sync_playwright() as p:
    b = p.chromium.launch(args=ARGS)
    pg, logs = open_page(b, '?debug=1&fast=' + args.fast)
    E = lambda s, a=None: pg.evaluate(s, a)
    solo = args.only in ('', 'solo')
    if solo:
        E("() => { localStorage.clear(); __hp.resetSave(); }")
        frames(pg, 4); shot(pg, '01-title.png')
        check('boots to the title with the whole map streamed', E("() => __hp.mode === 'title' && __hp.G.chunkStats().n === 256"))

        # ---- free roam on the bike
        pg.click('#titleBtns [data-a=ride]'); frames(pg, 3)
        E("() => { __hp.teleport(300, 800, Math.atan2(170, 240), 'bike'); __hp.forceInput = { throttle: 1 }; }")
        pg.wait_for_function('() => __hp.rider.speed > 7', timeout=60000)
        check('free roam: pedalling gets the bike moving', E("() => __hp.mode === 'play' && __hp.rider.sport === 'bike' && __hp.rider.speed > 7"), E("() => __hp.rider.speed"))
        shot(pg, '02-bike-free-roam.png')
        E("() => { __hp.forceInput = null; }")
        # ---- sport switching by key
        got = []
        for k, s in [('Digit2', 'ski'), ('Digit3', 'snowboard'), ('Digit1', 'bike')]:
            pg.keyboard.press(k); frames(pg, 2); got.append(E("() => __hp.rider.sport"))
        check('number keys switch sport instantly', got == ['ski', 'snowboard', 'bike'], got)
        # ---- kicker jump with a spin
        E("""() => { const k = __hp.TR.KICKERS.find((q) => Math.hypot(q.x - 330, q.z - 690) < 5); __hp.teleport(k.x - k.fx * 26, k.z - k.fz * 26, k.yaw, 'bike'); const r = __hp.rider; r.vx = k.fx * 13; r.vz = k.fz * 13;
          window.__lands = []; window.__air = 0; __hp.forceInput = { spin: 0 }; }""")
        pg.wait_for_function("() => { if (!__hp.rider.ground) { window.__air++; __hp.forceInput = { spin: Math.abs(__hp.rider.spinAcc) < 2.2 ? 1 : 0 }; } return window.__air > 3; }", polling=30, timeout=60000)
        shot(pg, '03-kicker-air.png')
        pg.wait_for_function("() => __hp.rider.ground || __hp.rider.crashed", timeout=60000)
        E("() => { __hp.forceInput = null; }")
        check('a kicker launches the rider into the air and lands', E("() => window.__air > 3 && (__hp.rider.ground || __hp.rider.crashed)"))
        # ---- crash, ragdoll, rewind
        E("() => { __hp.teleport(262, 760, 0, 'bike'); }"); frames(pg, 20)
        E("() => { __hp.holdCrash = true; const r = __hp.rider; r.ground = false; r.y += 12; r.vz = 6; r.vy = 2; r.pitch = Math.PI; __hp.forceInput = {}; }")
        pg.wait_for_function("() => !!__hp.crash", timeout=60000); frames(pg, 8)
        shot(pg, '04-crash-ragdoll.png')
        check('a bad landing is a crash with a ragdoll', E("() => !!__hp.crash && __hp.rider.crashed"), E("() => __hp.crash && __hp.crash.why"))
        E("() => { __hp.holdCrash = false; }")
        E("() => { __hp.forceInput = null; }")
        pg.keyboard.down('KeyR'); frames(pg, 4); rw = E("() => __hp.rewinding"); pg.keyboard.up('KeyR'); frames(pg, 3)
        check('holding R rewinds out of the crash', rw and E("() => !__hp.rider.crashed && !__hp.crash"))
        # ---- the six sports
        E("() => { __hp.save.stars = { lakeside: 3, redcanyon: 3, couloir: 3, kasa: 3, shiro: 3, peakdrop: 3 }; __hp.writeSave(); }")
        E("() => { __hp.teleport(70, -1120, Math.PI * 0.02, 'snowboard'); __hp.forceInput = { throttle: 1 }; }"); pg.wait_for_function('() => __hp.rider.speed > 6', timeout=60000); shot(pg, '05-snowboard.png')
        E("() => { __hp.teleport(-30, -1120, Math.PI * 0.02, 'ski'); __hp.forceInput = { throttle: 1 }; }"); pg.wait_for_function('() => __hp.rider.speed > 6', timeout=60000); shot(pg, '06-ski.png')
        E("() => { __hp.forceInput = null; __hp.teleport(0, -1250, 0.05, 'wingsuit', 990); }"); frames(pg, 25); shot(pg, '07-wingsuit.png')
        fly = E("() => ({ s: __hp.rider.sport, v: __hp.rider.speed, c: __hp.rider.crashed })")
        check('wingsuit flies', fly['s'] == 'wingsuit' and fly['v'] > 25 and not fly['c'], fly)
        E("() => { __hp.teleport(900, 150, -2.4, 'paraglider', 480); }"); frames(pg, 20); shot(pg, '08-paraglider.png')
        E("() => { __hp.teleport(150, 300, Math.PI, 'rocketwing', 300); __hp.forceInput = { boost: true }; }"); frames(pg, 15); shot(pg, '09-rocket-wing.png')
        roc = E("() => ({ s: __hp.rider.sport, b: __hp.rider.boosting, f: __hp.rider.fuel })")
        check('all six sports ride (rocket wing unlocked by stars, boost burns fuel)', roc['s'] == 'rocketwing' and roc['f'] < 7, roc)
        E("() => { __hp.forceInput = null; }")
        # ---- an event: race with bots, finished by passing every gate
        E("() => __hp.startEvent('couloir')"); pg.wait_for_function("() => __hp.ev && __hp.ev.s.state === 'run'", timeout=60000)
        E("() => { __hp.forceInput = { throttle: 1 }; }"); frames(pg, 12); shot(pg, '10-race-couloir.png')
        bots = E("() => __hp.ev.s.bots.length")
        E("""async () => { const s = __hp.ev.s; for (let i = s.me.cp; i < s.cps.length; i++) { const c = s.cps[i], q = s.cps[i - 1]; const yaw = Math.atan2(c.x - q.x, c.z - q.z);
            __hp.teleport(c.x - Math.sin(yaw) * 6, c.z - Math.cos(yaw) * 6, yaw, 'ski'); await new Promise((r) => setTimeout(r, 120)); __hp.rider.vx = Math.sin(yaw) * 20; __hp.rider.vz = Math.cos(yaw) * 20;
            const t0 = performance.now(); while (__hp.ev && !__hp.ev.done && s.me.cp <= i && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50)); } }""")
        pg.wait_for_function("() => __hp.ui.isOpen() === 'results'", timeout=60000); frames(pg, 2)
        shot(pg, '11-results.png')
        res = E("() => ({ t: __hp.lastResult.time, st: __hp.lastResult.stars, cr: __hp.save.credits, best: __hp.save.best.couloir, ghost: !!__hp.loadGhost('couloir') })")
        check('race with %d bots finishes: results, best time, credits and a ghost saved' % bots, bots == 6 and res['t'] and res['best'] and res['cr'] > 250 and res['ghost'], res)
        E("() => { __hp.forceInput = null; }")
        # ---- mass start with 20 bots
        E("() => __hp.startEvent('mass')"); pg.wait_for_function("() => __hp.ev && __hp.ev.s.t > 1.5", timeout=90000); frames(pg, 4)
        shot(pg, '12-mass-start.png')
        ms = E("() => ({ n: __hp.ev.s.bots.length, moving: __hp.ev.s.bots.filter((b) => b.r.speed > 2).length })")
        check('mass start: 20 bots racing down', ms['n'] == 20 and ms['moving'] >= 15, ms)
        E("() => __hp.endEvent()")
        # ---- settings: key remap, 480p toggle
        E("() => __hp.ui.settings()"); pg.click("[data-a=stab][data-v=controls]"); pg.click("[data-a=bind][data-v=jump]"); pg.keyboard.press('KeyJ'); frames(pg, 2)
        shot(pg, '13-settings-keys.png')
        check('key remap: jump moved to J and saved', E("() => __hp.settings.keys.jump === 'KeyJ' && JSON.parse(localStorage.getItem('hpeaks.settings.v1')).keys.jump === 'KeyJ'"))
        pg.click("[data-a=keysreset]"); pg.click("[data-a=stab][data-v=graphics]"); pg.click("[data-a=tog][data-v=ps2]"); E("() => __hp.ui.closeAll()"); frames(pg, 4)
        shot(pg, '14-480p-off.png'); off = E("() => __hp.settings.ps2 === false")
        E("() => { __hp.settings.ps2 = true; __hp.applySettings(); }"); frames(pg, 2)
        check('480p toggle switches the PS2 pass off and on', off and E("() => __hp.settings.ps2"))
        # ---- career: buy gear with in-game credits
        E("() => { __hp.save.credits = 5000; __hp.writeSave(); __hp.ui.career(); }"); pg.click("[data-a=buy][data-v=ski_free]"); frames(pg, 2)
        shot(pg, '15-career-gear.png')
        check('career: buying gear spends credits and equips it', E("() => __hp.save.owned.includes('ski_free') && __hp.save.gear.ski === 'ski_free' && __hp.save.credits === 5000 - __hp.D.GEARS.ski_free.price"))
        E("() => __hp.ui.events()"); frames(pg, 2); shot(pg, '16-events.png'); E("() => __hp.ui.closeAll()")
    # ---- online room over the local PeerJS server
    if args.only in ('', 'online') and peer_up(args.peer_port):
        q = '?debug=1&fast=%s&peerhost=127.0.0.1&peerport=%d' % (args.fast, args.peer_port)
        pa, la = open_page(b, q); pb, lb = open_page(b, q)
        EA = lambda s: pa.evaluate(s); EB = lambda s: pb.evaluate(s)
        code = EA("async () => { __hp.save.name = 'Host'; return await __hp.online.host(); }")
        pb.evaluate("async (c) => { __hp.save.name = 'Guest'; await __hp.online.join(c); }", code)
        pa.wait_for_function("() => __hp.online.roster().length === 2", timeout=60000); pb.wait_for_function("() => __hp.online.roster().length === 2 && __hp.online.remotes().length === 1", timeout=60000)
        EA("() => __hp.teleport(262, 760, Math.PI, 'bike')"); EB("() => __hp.teleport(266, 752, Math.PI, 'bike')"); frames(pa, 10); frames(pb, 10)
        shot(pb, '17-online-ride.png')
        EA("() => __hp.online.startRace('lakeside')")
        pb.wait_for_function("() => __hp.ev && __hp.ev.online && __hp.ev.e.id === 'lakeside'", timeout=60000)
        pa.wait_for_function("() => __hp.ev && __hp.ev.s.remote.size === 1", timeout=60000); frames(pa, 6)
        shot(pa, '18-online-race.png')
        check('online: two pages share a room, see each other and race together', EA("() => __hp.ev.s.standings(__hp.rider).length === 2") and EB("() => __hp.online.roster().some((r) => r.name === 'Host')"), code)
        EA("() => __hp.online.leave()"); EB("() => __hp.online.leave()")
    elif args.only in ('', 'online'):
        check('online: local PeerJS server reachable', False, 'no server on port %d' % args.peer_port)
    errs = [l for L in logs_all for l in L if l[0] in ('error', 'pageerror')]
    check('zero console errors', not errs, errs[:5])
    fps = E("() => __hp.fps")
    b.close()
if peer_proc: peer_proc.terminate()
ok = all(r[1] for r in results)
print('%d/%d checks passed in %.0f s (SwiftShader fps about %s); screenshots in %s' % (sum(r[1] for r in results), len(results), time.time() - t_start, fps, args.shots))
sys.exit(0 if ok else 1)

// Foyez AI Voice Assistant — self-diagnosis (v6.0.0)
// The assistant checks itself and explains, in plain language, what is
// wrong and exactly how to fix it. Pure logic (diagnose) is testable
// outside Electron; runSelfCheck gathers the real signals in the app.
(function () {
  'use strict';

  // env: {online, hasKey, micPermission ('granted'|'denied'|'prompt'|'unknown'),
  //       micOn, voiceOn, ttsVoices, typingOk (true|false|null),
  //       connectors: {name: bool}, updateAvailable (bool|null)}
  function diagnose(env) {
    var issues = [];
    function add(level, problem, fix) { issues.push({ level: level, problem: problem, fix: fix }); }

    if (!env.online) add('error',
      'No internet connection, so my online voice brain cannot work.',
      'Connect this PC to Wi-Fi or cable internet, then click my face to wake me again. Local Mode still works for simple commands.');
    if (!env.hasKey) add('error',
      'No Gemini API key is saved, so I cannot talk online yet.',
      'Open Tools, then Free API Keys, then Gemini. Create a free key, click my sleeping face, paste the key and press Save and wake up. Never give a card.');
    if (env.micPermission === 'denied') add('error',
      'Windows is blocking my microphone, so I cannot hear you.',
      'Open Windows Settings, then Privacy and security, then Microphone. Turn on microphone access and allow desktop apps, then restart me.');
    else if (env.micPermission === 'prompt') add('warn',
      'Microphone permission is not confirmed yet.',
      'When Windows asks, click Allow for the microphone. You can also check Windows Settings, Privacy and security, Microphone.');
    if (env.micOn === false) add('warn',
      'My microphone is switched OFF in the app.',
      'Press the Mic OFF button under my face so it shows Mic ON.');
    if (env.voiceOn === false) add('warn',
      'My voice replies are switched OFF, so I only write text.',
      'Press the Voice OFF button under my face so it shows Voice ON.');
    if (env.ttsVoices === 0) add('warn',
      'No Windows speaking voice was found for reading text aloud.',
      'Open Windows Settings, then Time and language, then Speech, and add a voice. My Gemini voice can still work online.');
    if (env.typingOk === false) add('error',
      'My typing and clicking control is not working on this PC right now.',
      'Open Settings and press Test typing. If Windows Security blocked me, open Windows Security, Virus and threat protection, Protection history, and Allow Foyez AI Voice Assistant. Then restart me.');
    var conn = env.connectors || {};
    var names = Object.keys(conn);
    if (names.length && !names.some(function (n) { return conn[n]; })) add('warn',
      'No backup AI is connected. If the Gemini free limit ends, I will have no backup brain.',
      'Open Connection and add one free key, for example Groq or OpenRouter, then press Save and Test. It is optional but recommended.');
    if (env.updateAvailable) add('info',
      'A newer version of me is available.',
      'Open Update, press Check for update, then Download update and Install update. Your keys and memory are kept.');
    return issues;
  }

  function summarise(issues) {
    if (!issues.length) return 'I checked myself. Everything looks good: internet, key, microphone, voice and typing control are ready.';
    var first = issues[0];
    var text = 'I found ' + issues.length + (issues.length === 1 ? ' problem. ' : ' problems. ');
    text += first.problem + ' Fix: ' + first.fix;
    if (issues.length > 1) text += ' The other problems and fixes are shown on my screen in Tools, Self Check.';
    return text;
  }

  async function gather() {
    var env = {
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      hasKey: false, micPermission: 'unknown',
      micOn: true, voiceOn: true,
      ttsVoices: (typeof speechSynthesis !== 'undefined') ? speechSynthesis.getVoices().length : 0,
      typingOk: null, connectors: {}, updateAvailable: null
    };
    try {
      var micBtn = document.getElementById('micBtn');
      if (micBtn) env.micOn = !/OFF/i.test(micBtn.textContent);
      var voiceBtn = document.getElementById('voiceBtn');
      if (voiceBtn) env.voiceOn = !/OFF/i.test(voiceBtn.textContent);
    } catch (e) {}
    try {
      if (navigator.permissions && navigator.permissions.query) {
        var p = await navigator.permissions.query({ name: 'microphone' });
        env.micPermission = p.state;
      }
    } catch (e) {}
    try {
      if (window.agent && window.agent.getKey) env.hasKey = !!(await window.agent.getKey());
    } catch (e) {}
    try {
      if (window.agent && window.agent.aiStatus) {
        var st = await window.agent.aiStatus();
        if (st && typeof st === 'object') {
          Object.keys(st).forEach(function (k) {
            var v = st[k];
            env.connectors[k] = !!(v && (v.connected || v.hasKey || v.ok || v === true));
          });
        }
      }
    } catch (e) {}
    try {
      if (window.agent && window.agent.inputStatus) {
        var inp = await window.agent.inputStatus();
        if (inp && typeof inp === 'object') env.typingOk = !!(inp.ok || inp.ready || inp.available);
        else if (typeof inp === 'boolean') env.typingOk = inp;
      }
    } catch (e) {}
    return env;
  }

  var announced = {}; // announce each problem once per session, never nag

  async function runSelfCheck(opts) {
    opts = opts || {};
    var env = await gather();
    var issues = diagnose(env);
    var box = document.getElementById('healthResults');
    if (box) {
      box.innerHTML = issues.length
        ? issues.map(function (i) {
            return '<div class="healthItem ' + i.level + '"><b>' +
              (i.level === 'error' ? '🔴 Problem: ' : i.level === 'warn' ? '🟡 Warning: ' : '🔵 Note: ') +
              i.problem + '</b><br>✅ Fix: ' + i.fix + '</div>';
          }).join('')
        : '<div class="healthItem ok"><b>🟢 All good.</b><br>Internet, key, microphone, voice and typing control are ready.</div>';
    }
    var summary = summarise(issues);
    var tr = document.getElementById('transcript');
    if (tr) tr.textContent = 'AI: ' + summary;
    if (opts.speak !== false && typeof window.speakLocal === 'function') window.speakLocal(summary);
    return { env: env, issues: issues, summary: summary };
  }

  // Proactive: check shortly after start; announce a NEW problem once only.
  function watchOnce() {
    setTimeout(async function () {
      try {
        var env = await gather();
        var issues = diagnose(env).filter(function (i) { return i.level === 'error'; });
        for (var k = 0; k < issues.length; k++) {
          if (!announced[issues[k].problem]) {
            announced[issues[k].problem] = true;
            var msg = 'I checked myself and found a problem. ' + issues[k].problem + ' Fix: ' + issues[k].fix;
            var tr = document.getElementById('transcript');
            if (tr) tr.textContent = 'AI: ' + msg;
            if (typeof window.speakLocal === 'function') window.speakLocal(msg);
            break; // one announcement, not a list of nags
          }
        }
      } catch (e) {}
    }, 6000);
  }

  var api = { diagnose: diagnose, summarise: summarise, runSelfCheck: runSelfCheck, watchOnce: watchOnce };
  if (typeof window !== 'undefined') { window.FoyezHealth = api; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

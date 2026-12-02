'use strict';

/*
 * ثبات شاشة الأذان وإغلاق التطبيق بعد الأذان:
 * - الشاشة لا تعلق إذا أعطى البثّ مدة لا نهائية (نستخدم مدة الأذان المسجَّلة).
 * - ساعة إنقاذ تُنهي الأذان لو لم يصل حدث «انتهى»، وكشف توقّف الصوت.
 * - الإغلاق يبدأ عدّه من انتهاء أذان الصلاة مباشرة، وأي لمسة تلغيه.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const ui = read('prayer-ui.js');
const Sleep = require('../prayer-ui.js');

test('شاشة الأذان: مدة معروفة من بيانات الأذان حتى لو كان البثّ بلا مدة', () => {
  assert.match(ui, /state\.playingSeconds = Math\.max\(30, num\(item\.seconds, 180\)\);/);
  assert.match(ui, /const total = Number\.isFinite\(audio\.duration\) && audio\.duration > 0\s*\n?\s*\? audio\.duration\s*\n?\s*: Math\.max\(0, num\(state\.playingSeconds, 0\)\);/);
  assert.match(ui, /refs\.total\.textContent = total \? clockText\(total\) : '—';/);
});

test('شاشة الأذان: ساعة إنقاذ تُنهي الأذان وكشف تعليق الصوت', () => {
  assert.match(ui, /const limitMs = \(state\.playingSeconds \+ 20\) \* 1000;/);
  assert.match(ui, /state\.adhanWatchdog = setTimeout\(\(\) => \{/);
  assert.match(ui, /endAdhanPlayback\('watchdog'\);/);
  assert.match(ui, /state\.stallTimer = setInterval\(\(\) => \{/);
  assert.match(ui, /if \(Date\.now\(\) - \(state\.lastProgressAt \|\| Date\.now\(\)\) < 45000\) return;/);
  assert.match(ui, /endAdhanPlayback\('stalled'\);/);
});

test('شاشة الأذان: إنهاء موحّد يوقف الصوت ويغلق الشاشة وينظّف المؤقتات', () => {
  assert.match(ui, /function endAdhanPlayback\(reason\) \{/);
  const body = ui.slice(ui.indexOf('function endAdhanPlayback(reason)'), ui.indexOf('function endAdhanPlayback(reason)') + 900);
  assert.match(body, /clearTimeout\(state\.adhanWatchdog\)/);
  assert.match(body, /clearInterval\(state\.stallTimer\)/);
  assert.match(body, /audio\.pause\(\)/);
  assert.match(body, /closeAdhanScreen\(\)/);
  assert.match(body, /noteAdhanEnded\(reason \|\| 'ended'\)/);
  assert.match(ui, /audio\.onended = \(\) => \{[\s\S]{0,160}endAdhanPlayback\('ended'\);/);
});

test('إغلاق التطبيق: مؤقّت مستقل يعمل والشاشة مضاءة', () => {
  assert.match(ui, /function startCloseTicker\(\) \{/);
  assert.match(ui, /if \(!hasScreenGuard\(\)\) return;/);
  assert.match(ui, /sleepState\.closeTicker = setInterval\(\(\) => \{/);
  assert.match(ui, /if \(!decision \|\| decision\.action !== 'wait'\) stopCloseTicker\(\);/);
  // يبدأ من انتهاء الأذان نفسه لا من إطفاء الشاشة
  const body = ui.slice(ui.indexOf('function noteAdhanEnded'), ui.indexOf('function noteAdhanEnded') + 700);
  assert.match(body, /startCloseTicker\(\)/);
  // وأي أذان جديد أو لمسة يلغيه
  assert.match(ui, /function cancelScheduledClose\(\) \{\s*\n\s*stopCloseTicker\(\);/);
});

test('إغلاق التطبيق: لا إغلاق لمعاينة ولا قبل انتهاء أذان حقيقي', () => {
  const cfg = Sleep.closeConfig({ enabled: true, delayMs: 20000 });
  const noAdhan = Sleep.decideClose({ closeEligible: true, lastInteraction: 1000 }, 60000, cfg);
  assert.equal(noAdhan.reason, 'no-adhan-yet');
  const preview = Sleep.decideClose(
    { closeEligible: false, adhanEndedAt: 1000, lastInteraction: 1000 }, 600000, cfg);
  assert.equal(preview.reason, 'not-live-adhan');
  const live = Sleep.decideClose(
    { closeEligible: true, adhanEndedAt: 1000, lastInteraction: 1000, screenOn: true }, 600000, cfg);
  assert.equal(live.action, 'close');
  const touchedAtEnd = Sleep.decideClose(
    { closeEligible: true, adhanEndedAt: 1000, lastInteraction: 590000 }, 600000, cfg);
  assert.equal(touchedAtEnd.action, 'wait');
});

test('اختيار مؤذن يجهّز ملفه في الخلفية فلا يُبثّ وقت الصلاة', () => {
  assert.match(ui, /async function warmAdhanCache\(item\) \{/);
  assert.match(ui, /if \(act === 'use'\) \{[\s\S]{0,200}warmAdhanCache\(item\);/);
  assert.match(ui, /if \(act === 'use-fajr'\) \{[\s\S]{0,200}warmAdhanCache\(item\);/);
});

test('نص الإعداد يطابق السلوك: إغلاق بعد انتهاء الأذان وأي لمسة تلغيه', () => {
  const html = read('index.html');
  assert.match(html, /إغلاق التطبيق بعد انتهاء الأذان/);
  assert.match(html, /أي لمسة للشاشة تلغي الإغلاق/);
  assert.doesNotMatch(html, /لا يبقى يعمل والشاشة مطفية/);
});

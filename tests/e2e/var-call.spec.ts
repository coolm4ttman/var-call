import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { DECISIONS } from '../../src/decisions';
import { roundSeconds } from '../../src/game';

const fakeYouTube = readFileSync(new URL('./fake-youtube.js', import.meta.url), 'utf8');
const PHONE = { width: 360, height: 740 }, TV = { width: 1456, height: 816 };

/** A separate browser profile (its own localStorage, so its own player id) with YouTube faked */
async function profile(browser: Browser, viewport = PHONE) {
  const context = await browser.newContext({ viewport });
  await context.route('**/iframe_api', r => r.fulfill({ contentType: 'text/javascript', body: fakeYouTube }));
  await context.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  return context;
}
/** The TV adds a simulated crowd unless told not to. Most tests turn it off so the numbers are exact. */
async function openTv(context: BrowserContext, crowd = false) {
  const page = await context.newPage();
  await page.clock.install();
  await page.goto('/#tv');
  await expect(page.locator('#qr svg')).toBeVisible();
  if (!crowd) await page.locator('#tcrowd').click();
  return page;
}
const roomOf = (tv: Page) => tv.evaluate(() => localStorage.getItem('var-room'));
async function openPhone(browser: Browser, room: string | null) {
  const page = await (await profile(browser)).newPage();
  await page.goto('/#room-' + room);
  return page;
}
const option = (page: Page, i: number) => page.locator(`#opts button[data-i="${i}"]`);
const stake = (page: Page, v: number) => page.locator(`#stakes button[data-v="${v}"]`).click();
const noSidewaysScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
const yt = (page: Page) => page.evaluate(() => { const y = (window as any).__yt; return { loads: y.loads.length, video: y.player?.v, state: y.player?.state, time: y.player?.getCurrentTime(), muted: y.player?.muted }; });
const wipe = (page: Page) => page.locator('#wipe');

test('one TV and three phones through a full round', async ({ browser }) => {
  const d = DECISIONS[0]; // VAR gave "No penalty"
  const tv = await openTv(await profile(browser, TV));
  const room = await roomOf(tv);
  await expect(tv.locator('#tst')).toHaveText('Up next');
  await expect(tv.locator('#L .cap')).toHaveText(d.caption);

  /* two phones join and vote before the check starts */
  const a = await openPhone(browser, room), b = await openPhone(browser, room);
  for (const p of [a, b]) {
    await expect(p.locator('#st')).toHaveText('Voting is open');
    await expect(p.locator('#live')).toBeHidden();
    await expect(p.locator('#note')).toHaveText('Real decisions, real votes.');
    await expect(p.locator('#go')).toBeHidden();
    await expect(p.locator('#qt')).toHaveText('What will VAR decide?');
    await option(p, 0).click(); // Penalty
    await expect(p.locator('#qt')).toHaveText("What's the right call?");
    await option(p, 0).click(); // Penalty
    await expect(p.locator('#mh')).toHaveText('Your bets');
    await expect(p.locator('#bal')).toHaveText('800');
    await noSidewaysScroll(p);
  }
  await expect(tv.locator('#tst')).toHaveText('2 votes in');
  await expect(tv.locator('#foot')).toHaveText('');

  /* the TV starts the countdown: early votes still count */
  await tv.locator('#tgo').click();
  await expect(tv.locator('#tsec')).toBeVisible();
  await expect(tv.locator('#sub')).toHaveText('2 votes');
  await expect(a.locator('#st')).toHaveText('Bets close in');

  /* a late joiner bets big the other way */
  const c = await openPhone(browser, room);
  await expect(c.locator('#st')).toHaveText('Bets close in');
  await stake(c, 250);
  await option(c, 1).click(); // No penalty
  await option(c, 1).click(); // No penalty
  await expect(tv.locator('#sub')).toHaveText('3 votes');

  /* phone A changes its mind on the first question */
  await a.locator('#mine button[data-q="0"]').click();
  await option(a, 1).click(); // No penalty
  await expect(a.locator('#bal')).toHaveText('800');
  await expect(c.locator('#mine button[data-q="0"] em')).toHaveText('67%agree');

  /* "Fans say" counts people: two on Penalty with 200 points beat one on No penalty with 250 */
  await expect(tv.locator('#vote .line').nth(0)).toContainText('Penalty67%');
  await expect(tv.locator('#vote .line').nth(1)).toContainText('No penalty33%');

  /* run the clock down, then let it close, decide and finish */
  await tv.clock.fastForward((roundSeconds(d) - 3) * 1000);
  await expect(tv.locator('#tbars')).toBeVisible({ timeout: 20_000 });
  await expect(tv.locator('#td')).toHaveText('No penalty');
  await expect(tv.locator('#tbars .line').nth(0)).toContainText('Penalty67%'); // the result uses the same bars as the live vote
  await expect(tv.locator('#tbars .line').nth(1)).toContainText('No penalty33%');
  await expect(tv.locator('#tbars .line').nth(1)).toHaveClass(/lost/);
  await expect(tv.locator('#tbars .line').nth(0)).not.toHaveClass(/lost/);
  await expect(tv.locator('#tsub')).toHaveText('3 votes');
  await expect(tv.locator('#tpb')).toHaveClass('dis');
  await expect(tv.locator('#verdict')).toHaveText('Fans say VAR got it wrong');

  /* pooled odds, no cut. Question 1 pool is 100 v 350, question 2 is 200 v 250 */
  for (const [p, net, bal, why] of [
    [a, '+154', '1,154', 'points. You called both right'],      // 129 + 225 back on 200
    [b, '+25', '1,025', 'points. You got one out of two'],      // 225 back on 200
    [c, '−179', '821', 'points. You got one out of two'],       // 321 back on 500
  ] as const) {
    await expect(p.locator('#net')).toHaveText(net);
    await expect(p.locator('#bal')).toHaveText(bal);
    await expect(p.locator('#why')).toHaveText(why);
    await expect(p.locator('#rd')).toHaveText('No penalty');
    await expect(p.locator('#rp')).toHaveText('Penalty');
    await expect(p.locator('#rs')).toHaveText('67%');
    await expect(p.locator('#next')).toBeHidden();
    await noSidewaysScroll(p);
  }

  /* someone who joins after it's over sees the result and has no bet */
  const late = await openPhone(browser, room);
  await expect(late.locator('#rp')).toHaveText('Penalty');
  await expect(late.locator('#why')).toHaveText("You didn't bet on this one");

  /* next decision: phones follow and keep their points */
  await tv.locator('#tgo').click();
  for (const p of [a, late]) {
    await expect(p.locator('#top .cap')).toHaveText(DECISIONS[1].caption);
    await expect(p.locator('#st')).toHaveText('Voting is open');
  }
  await expect(a.locator('#bal')).toHaveText('1,154');
});

test('votes before the start can be changed until the check closes, not after', async ({ browser }) => {
  const tv = await openTv(await profile(browser, TV));
  const phone = await openPhone(browser, await roomOf(tv));
  await option(phone, 0).click();
  await option(phone, 0).click();
  await expect(tv.locator('#tst')).toHaveText('1 vote in');

  await phone.locator('#mine button[data-q="1"]').click(); // change it while still in ready
  await stake(phone, 500);
  await option(phone, 1).click();
  await expect(phone.locator('#bal')).toHaveText('400');

  await tv.locator('#tgo').click();
  await expect(tv.locator('#vote .line').nth(1)).toContainText('100%');
  await phone.locator('#mine button[data-q="1"]').click(); // and again during the check
  await option(phone, 0).click();
  await expect(tv.locator('#vote .line').nth(0)).toContainText('100%');

  await tv.clock.fastForward(27_000);
  await expect(phone.locator('#st')).toHaveText('Bets closed', { timeout: 10_000 });
  await expect(phone.locator('#mine button[data-q="1"]')).toBeDisabled();
  await expect(phone.locator('#ask')).toBeHidden();
});

test('skipping a round refunds open bets', async ({ browser }) => {
  const tv = await openTv(await profile(browser, TV));
  const phone = await openPhone(browser, await roomOf(tv));
  await stake(phone, 500);
  await option(phone, 0).click();
  await option(phone, 1).click();
  await expect(phone.locator('#bal')).toHaveText('0');
  await expect(tv.locator('#tst')).toHaveText('1 vote in');
  await tv.locator('#tnext').click();
  await expect(phone.locator('#top .cap')).toHaveText(DECISIONS[1].caption);
  await expect(phone.locator('#bal')).toHaveText('1,000');
  await expect(tv.locator('#tst')).toHaveText('Up next');
});

test('with two TV tabs in one browser, only the last used one sends', async ({ browser }) => {
  const context = await profile(browser, TV);
  const first = await openTv(context), second = await openTv(context);
  const phone = await openPhone(browser, await roomOf(first));
  const cap = phone.locator('#top .cap');
  await expect(phone.locator('#st')).toHaveText('Voting is open');

  await second.locator('#tnext').click(); // second tab was used last: it is in charge, now on decision 2
  await expect(cap).toHaveText(DECISIONS[1].caption);
  await phone.waitForTimeout(1500); // the first tab still shows decision 1 but must stay quiet
  await expect(cap).toHaveText(DECISIONS[1].caption);

  await first.locator('#tnext').click(); // using the first tab hands it control
  await first.locator('#tnext').click();
  await expect(cap).toHaveText(DECISIONS[2].caption);
  await phone.waitForTimeout(1500);
  await expect(cap).toHaveText(DECISIONS[2].caption);
});

test('skipping quickly never leaves a clip stuck', async ({ browser }) => {
  const tv = await openTv(await profile(browser, TV));
  await expect(wipe(tv)).toHaveClass('off', { timeout: 15_000 }); // the VAR screen lifts once the first clip is playing
  expect((await yt(tv)).loads).toBe(1);

  await tv.evaluate(() => { for (let i = 0; i < 12; i++) document.getElementById('tnext')!.click(); });
  const d = DECISIONS[12 % DECISIONS.length];
  await expect(tv.locator('#L .cap')).toHaveText(d.caption);
  await expect(wipe(tv)).not.toHaveClass('off'); // covered while it changes
  await expect(wipe(tv)).toHaveClass('off', { timeout: 15_000 });
  const now = await yt(tv);
  expect(now).toMatchObject({ video: d.youtubeId, state: 1, loads: 2 }); // 12 skips, one load
  expect(now.time).toBeGreaterThanOrEqual(d.clip[0] - .3);
  expect(now.time).toBeLessThan(d.clip[1]);
});

test('a clip that never starts is loaded again after 11 seconds', async ({ browser }) => {
  const tv = await openTv(await profile(browser, TV));
  await expect(wipe(tv)).toHaveClass('off', { timeout: 15_000 });
  await tv.evaluate(() => { (window as any).__ytHang = 1; }); // the next load buffers forever
  await tv.locator('#tnext').click();
  await tv.waitForTimeout(1000);
  expect(await yt(tv)).toMatchObject({ loads: 2, state: 3 });
  await tv.clock.fastForward(11_000);
  await expect(wipe(tv)).toHaveClass('off', { timeout: 15_000 });
  expect(await yt(tv)).toMatchObject({ loads: 3, state: 1, video: DECISIONS[1].youtubeId });
});

test('clips start early behind the VAR screen and loop before the end', async ({ browser }) => {
  const page = await (await profile(browser)).newPage();
  await page.clock.install();
  await page.goto('/');
  const d = DECISIONS[0];
  await expect(wipe(page)).not.toHaveClass('off');
  await page.waitForFunction(() => (window as any).__yt?.player?.state === 1);
  expect((await yt(page)).time).toBeLessThan(d.clip[0] - 4); // started 5.2s early
  await expect(wipe(page)).toHaveClass('off', { timeout: 15_000 });
  expect((await yt(page)).time).toBeGreaterThanOrEqual(d.clip[0] - .3);
  expect(await yt(page)).toMatchObject({ muted: true, video: d.youtubeId });

  await page.clock.runFor((d.clip[1] - d.clip[0] + 1) * 1000); // play to the end of the incident
  const after = await yt(page);
  expect(after.time).toBeLessThan(d.clip[1]); // it went back instead of running on to the end cards
  expect(await page.evaluate(() => (window as any).__yt.seeks.at(-1))).toBeCloseTo(d.clip[0] - 5.2);
});

test('the sound icon unmutes, and carries on muted if the browser pauses the video for it', async ({ browser }) => {
  const page = await (await profile(browser)).newPage();
  await page.goto('/');
  const sound = page.locator('#mute');
  await expect(wipe(page)).toHaveClass('off', { timeout: 15_000 });
  await expect(sound).toHaveAttribute('aria-label', 'Sound on');
  await expect(sound.locator('.off')).toBeVisible(); // crossed-out speaker while muted
  const box = (await sound.boundingBox())!, shot = (await page.locator('#shot').boundingBox())!;
  expect(box.x - shot.x).toBeLessThan(16); // bottom left, over the video
  expect(shot.y + shot.height - box.y - box.height).toBeLessThan(16);
  await expect(page.locator('#links')).toHaveCount(0);

  await sound.click();
  await expect(sound).toHaveAttribute('aria-label', 'Sound off');
  await expect(sound.locator('.on')).toBeVisible();
  await expect(sound.locator('.off')).toBeHidden();
  await page.waitForTimeout(1500);
  expect(await yt(page)).toMatchObject({ muted: false, state: 1 });
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');

  await page.evaluate(() => { (window as any).__ytPauseOnUnmute = true; });
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false', { timeout: 5000 }); // gave up on sound
  await expect.poll(() => yt(page)).toMatchObject({ muted: true, state: 1 }); // and kept playing
});

test('the TV keeps its "Sound on" button in the control bar and shows no icon over the clip', async ({ browser }) => {
  const tv = await openTv(await profile(browser, TV));
  await expect(tv.locator('#mute')).toBeHidden();
  await tv.locator('#ctl .snd').click();
  await expect(tv.locator('#ctl .snd')).toHaveText('Sound off');
});

test('all nine decisions play through solo at 360px, one question at a time', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await (await profile(browser)).newPage();
  await page.clock.install();
  await page.goto('/');
  await expect(page.locator('#tabs button')).toHaveCount(9);
  let points = 1000;

  for (const [n, d] of DECISIONS.entries()) {
    /* ready */
    await expect(page.locator('#top .cap')).toHaveText(d.caption);
    await expect(page.locator('#top .bug')).toHaveText(d.home + d.score + d.away + d.minute);
    await expect(page.locator(`#tabs button[data-t="${n}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#note')).toHaveText('Real decisions. The crowd is simulated.');
    await expect(page.locator('#ask')).toBeHidden();
    await expect.poll(async () => (await yt(page)).video).toBe(d.youtubeId);
    await noSidewaysScroll(page);

    /* check: one question at a time, then your bets */
    await page.locator('#go').click();
    await expect(page.locator('#sec')).toHaveText(String(roundSeconds(d)));
    await expect(page.locator('#qt')).toHaveText('What will VAR decide?');
    await expect(option(page, 0).locator('span')).toHaveText(d.options[0]);
    await expect(option(page, 1).locator('span')).toHaveText(d.options[1]);
    await expect(page.locator('#mine')).toBeHidden();
    await noSidewaysScroll(page);
    await option(page, d.won).click();
    await expect(page.locator('#qt')).toHaveText("What's the right call?");
    await expect(page.locator('#mine')).toBeHidden();
    await noSidewaysScroll(page);
    await option(page, 0).click();
    await expect(page.locator('#ask')).toBeHidden();
    await expect(page.locator('#mine')).toBeVisible();
    await expect(page.locator('#bal')).toHaveText((points - 200).toLocaleString('en-GB'));
    await noSidewaysScroll(page);

    /* over */
    await page.clock.runFor((roundSeconds(d) + 1) * 1000);
    await expect(page.locator('#st')).toHaveText('Bets closed');
    await page.waitForTimeout(200); // let the last count after voting closes come back
    await page.clock.runFor(7000);
    await expect(page.locator('#pay')).toBeVisible({ timeout: 15_000 }); // real time if the last count came back late
    await expect(page.locator('#rd')).toHaveText(d.options[d.won]);
    await expect(page.locator('#rp')).toHaveText(new RegExp(`^(${d.options[0]}|${d.options[1]})$`));
    const net = +(await page.locator('#net').innerText()).replace('−', '-').replace(/[+,]/g, '');
    expect(net).toBeGreaterThan(-200); // the bet on VAR's decision always wins something back
    points += net;
    await expect(page.locator('#bal')).toHaveText(points.toLocaleString('en-GB'));
    await noSidewaysScroll(page);
    await page.locator('#next').click();
  }
  await expect(page.locator('#top .cap')).toHaveText(DECISIONS[0].caption); // wrapped round to the first
  expect(await page.evaluate(() => localStorage.getItem('var-pts'))).toBe(String(points));
});

test('the TV runs a big simulated crowd by default and says so on every screen', async ({ browser }) => {
  const tv = await openTv(await profile(browser, TV), true);
  await expect(tv.locator('#tcrowd')).toHaveAttribute('aria-pressed', 'true');
  await expect(tv.locator('#foot')).toHaveText('Includes a simulated test crowd');
  const phone = await openPhone(browser, await roomOf(tv));
  await expect(phone.locator('#note')).toHaveText('Real decisions. The crowd is simulated.');
  await expect(phone.locator('#fans')).toBeHidden(); // nobody has voted yet

  await tv.locator('#tgo').click();
  const fans = async () => +(await phone.locator('#fans b').innerText()).replace(/,/g, '');
  await expect.poll(fans, { timeout: 10_000 }).toBeGreaterThan(5000); // thousands within seconds
  await expect(phone.locator('#clock')).toBeVisible();
  await expect(option(phone, 0).locator('b')).toHaveText(/^\d+%$/);
  await noSidewaysScroll(phone);

  await tv.locator('#tcrowd').click(); // turned off: the label stays for this round, since its numbers still include the crowd
  await expect(tv.locator('#foot')).toHaveText('Includes a simulated test crowd');
  await tv.locator('#tnext').click();
  await expect(tv.locator('#foot')).toHaveText('');
  await expect(phone.locator('#note')).toHaveText('Real decisions, real votes.');
});

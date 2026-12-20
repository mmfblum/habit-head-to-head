import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const origin = 'http://127.0.0.1:8080';
const mailpit = 'http://127.0.0.1:54324';
const id = randomUUID().slice(0, 8);
const first = { email: 'owner-' + id + '@zrizin.test', password: 'Zri#42a', name: 'Browser Owner' };
const second = { email: 'friend-' + id + '@zrizin.test', password: 'Zri#43b', name: 'Browser Friend' };
const updatedPassword = 'Zri#44c';
const leagueName = 'Browser Smoke ' + id;
const usedMessages = new Set();

async function emailLink(recipient) {
  for (let i = 0; i < 30; i++) {
    const response = await fetch(mailpit + '/api/v1/messages');
    if (!response.ok) throw new Error('Local Mailpit API unavailable');
    const { messages = [] } = await response.json();
    for (const item of messages) {
      if (usedMessages.has(item.ID) || !item.To?.some(to => to.Address?.toLowerCase() === recipient.toLowerCase())) continue;
      const message = await (await fetch(mailpit + '/api/v1/message/' + encodeURIComponent(item.ID))).json();
      const hrefs = [...String(message.HTML || '').matchAll(/href=["']([^"']+)["']/g)].map(match => match[1].replaceAll('&amp;', '&'));
      const link = hrefs.find(href => {
        try {
          const url = new URL(href);
          return ['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === '54321' && url.pathname.endsWith('/verify');
        } catch { return false; }
      });
      if (link) {
        usedMessages.add(item.ID);
        return link;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('Expected local auth email not found');
}

async function signUp(page, account, url = origin + '/auth') {
  await page.goto(url);
  await page.getByRole('tab', { name: 'Sign Up', exact: true }).click();
  await page.locator('#signup-name').fill(account.name);
  await page.locator('#signup-email').fill(account.email);
  await page.locator('#signup-password').fill(account.password);
  await page.getByRole('button', { name: 'Create Account', exact: true }).click();
  await page.getByText('Check Your Email', { exact: true }).waitFor();
  await page.goto(await emailLink(account.email));
}

async function signIn(page, email, password) {
  await page.goto(origin + '/auth');
  await page.locator('#signin-email').fill(email);
  await page.locator('#signin-password').fill(password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
}

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  await signUp(page, first);
  await page.getByRole('heading', { name: 'Welcome to Zrizin' }).waitFor();
  console.log('PASS: real local signup and email verification');
  await context.close();

  const recovery = await browser.newContext({ timezoneId: 'America/New_York' });
  const recoverPage = await recovery.newPage();
  recoverPage.setDefaultTimeout(25000);
  await signIn(recoverPage, first.email, first.password);
  await recoverPage.getByRole('heading', { name: 'Welcome to Zrizin' }).waitFor();
  await recoverPage.reload();
  await recoverPage.getByRole('heading', { name: 'Welcome to Zrizin' }).waitFor();
  await recovery.close();
  console.log('PASS: password sign-in and refresh persistence');

  const resetContext = await browser.newContext({ timezoneId: 'America/New_York' });
  const resetPage = await resetContext.newPage();
  resetPage.setDefaultTimeout(25000);
  await resetPage.goto(origin + '/auth');
  await resetPage.getByRole('button', { name: 'Forgot password?' }).click();
  await resetPage.locator('#forgot-email').fill(first.email);
  await resetPage.getByRole('button', { name: 'Send Reset Link' }).click();
  await resetPage.goto(await emailLink(first.email));
  await resetPage.getByText('Set New Password', { exact: true }).waitFor();
  await resetPage.locator('#new-password').fill(updatedPassword);
  await resetPage.locator('#confirm-password').fill(updatedPassword);
  await resetPage.getByRole('button', { name: 'Update Password' }).click();
  await resetPage.getByRole('heading', { name: 'Welcome to Zrizin' }).waitFor();
  await resetContext.close();
  console.log('PASS: password recovery link and reset form');

  const ownerContext = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width: 390, height: 844 } });
  const owner = await ownerContext.newPage();
  owner.setDefaultTimeout(30000);
  await signIn(owner, first.email, updatedPassword);
  await owner.getByRole('button', { name: 'Create a league', exact: true }).click();
  await owner.locator('#name').fill(leagueName);
  await owner.getByRole('button', { name: 'Create League', exact: true }).click();
  await owner.getByRole('heading', { name: 'Bring in the Competition' }).waitFor();
  const inviteCode = (await owner.locator('p.font-mono').innerText()).trim();
  assert.ok(inviteCode.length >= 4);
  await owner.getByRole('button', { name: 'Go to League', exact: true }).click();
  console.log('PASS: first league setup remains open through invitation screen');

  const friendContext = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width: 390, height: 844 } });
  const friend = await friendContext.newPage();
  friend.setDefaultTimeout(30000);
  await signUp(friend, second, origin + '/?join=' + encodeURIComponent(inviteCode));
  await friend.locator('#inviteCode').waitFor();
  assert.equal(await friend.locator('#inviteCode').inputValue(), inviteCode.toUpperCase());
  await friend.getByRole('button', { name: 'Join This League', exact: true }).click();
  await friend.waitForURL('**/league');
  await owner.reload();
  await owner.getByRole('button', { name: 'Schedule Season 1', exact: true }).click();
  await owner.getByRole('button', { name: 'Schedule Season 1', exact: true }).waitFor({ state: 'hidden' });
  console.log('PASS: friend signup retains invite; owner starts competition');
  await owner.goto(origin + '/');
  await owner.getByRole('heading', { name: 'Your scorecard', exact: true }).waitFor();
  await owner.reload();
  await owner.getByRole('heading', { name: 'Your scorecard', exact: true }).waitFor();
  const remembered = await ownerContext.storageState();
  const reopened = await browser.newContext({ storageState: remembered, viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York' });
  const returnPage = await reopened.newPage();
  await returnPage.goto(origin + '/');
  await returnPage.getByRole('heading', { name: 'Your scorecard', exact: true }).waitFor();
  assert.equal(await returnPage.locator('#signin-password').count(), 0);
  await returnPage.goto(origin + '/dashboard');
  await returnPage.getByRole('heading', { name: 'Make today count.', exact: true }).waitFor();
  await reopened.close();
  console.log('PASS: remembered session opens directly to scorecard; overview remains accessible');
  // Both users already have a league. Start a separate, one-week leaderboard
  // and verify the server score from the other player's browser.
  const cup = 'Friends ' + id;
  await owner.goto(origin + '/create-league');
  await owner.locator('#name').fill(cup);
  await owner.getByRole('button', { name: /^Leaderboard/ }).click();
  await owner.getByRole('button', { name: /1 week · Friendly challenge/ }).click();
  await owner.getByRole('button', { name: 'Create League', exact: true }).click();
  const cupCode = (await owner.locator('p.font-mono').innerText()).trim();
  const invite = origin + '/?join=' + encodeURIComponent(cupCode);
  await owner.getByRole('button', { name: 'Go to League', exact: true }).click();
  await friend.goto(invite);
  await friend.getByRole('button', { name: 'Join This League', exact: true }).click();
  await friend.waitForURL('**/league');
  await friend.getByRole('heading', { name: cup }).waitFor();
  await owner.goto(invite);
  await owner.getByRole('button', { name: 'Start Leaderboard', exact: true }).click();
  await owner.getByRole('heading', { name: /^(Practice|Week 1) Leaderboard$/i }).waitFor();
  await owner.goto(origin + '/tasks');
  await owner.getByRole('button', { name: 'Done +3', exact: true }).first().click();
  await owner.getByText(/1 of .* goals hit/).waitFor();
  await friend.goto(invite);
  await friend.getByRole('heading', { name: /^(Practice|Week 1) Leaderboard$/i }).waitFor();
  await friend.getByText('3 pts off the lead', { exact: true }).waitFor();
  await owner.locator('summary').click();
  await owner.locator('details').getByRole('button', { name: 'Missed', exact: true }).first().click();
  await owner.getByText(/0 of [1-9].* goals hit/).waitFor();
  await friend.reload();
  await friend.getByText('Tied for first', { exact: true }).first().waitFor();
  console.log('PASS: one-week leaderboard, repeated invitation, cross-player scoring and correction');
  await friendContext.close();
  await ownerContext.close();
} finally {
  await browser.close();
}

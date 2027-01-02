const cron = require('node-cron');
const mongoose = require('mongoose');
const GullakState = require('../models/GullakState');

const IST_OFFSET_MS = 330 * 60 * 1000;
const DEFAULT_START_MIN = 21 * 60; // 21:00 IST
const DEFAULT_END_MIN = 22 * 60 + 30; // 22:30 IST
const GULLAK_URL = 'https://eitherhub.vercel.app/gullak';
const DEFAULT_NAG_TEMPLATE =
  "🔔 **Digital Gullak Reminder** — Today's deposit is still pending!\nNext cell: **{cell}** (₹{amount})\nVerify now: {url}";
const DEFAULT_DEPOSIT_TEMPLATE =
  '✅ **Gullak Deposit Verified — {day}**\nAmount Paid: **{amount}**\nMethod: **{method}** (Ref: `{ref}`)\nProgress: **{done} / {total}** · **{saved} / {goal}**\nTime: {time}';

function getIstParts(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const dateKey = ist.toISOString().slice(0, 10); // YYYY-MM-DD
  const minutesOfDay = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return { dateKey, minutesOfDay };
}

function getIstDateKey(date = new Date()) {
  return getIstParts(date).dateKey;
}

function parseTimeToMinutes(hhmm, fallback) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || '').trim());
  if (!match) return fallback;
  return Number(match[1]) * 60 + Number(match[2]);
}

function isWithinNagWindow(minutesOfDay, startTime, endTime) {
  const startMin = parseTimeToMinutes(startTime, DEFAULT_START_MIN);
  const endMin = parseTimeToMinutes(endTime, DEFAULT_END_MIN);
  if (startMin <= endMin) {
    return minutesOfDay >= startMin && minutesOfDay <= endMin;
  }
  // Overnight window support (e.g. 23:00 to 01:00)
  return minutesOfDay >= startMin || minutesOfDay <= endMin;
}

function renderReminderTemplate(template, { cell, amount, url }) {
  const raw = String(template || '').trim() || DEFAULT_NAG_TEMPLATE;
  return raw
    .replace(/\{cell\}/gi, cell)
    .replace(/\{amount\}/gi, amount)
    .replace(/\{url\}/gi, url);
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortDate(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return '';
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return '';
  return `${SHORT_MONTHS[monthIdx]} ${day}`;
}

function formatCellLabel(cell, mode = 'matrix') {
  const isChallenge = mode === 'challenge365' || Boolean(cell?.cellKey && /^D\d+$/i.test(cell.cellKey));
  if (isChallenge) {
    const dayNum = Number(cell.dayNumber) || (Number(cell.row) + 1);
    const shortDate = formatShortDate(cell.dateStr);
    return shortDate ? `Day ${dayNum} (${shortDate})` : `Day ${dayNum}`;
  }
  return `R${cell.row + 1}:C${cell.col + 1}`;
}

function buildReminderContent(cells, isTest = false, options = {}) {
  const userId = String(options.discordUserId || '').trim();
  const mentionMode = options.mentionMode === 'everyone' ? 'everyone' : 'user';
  const mode = options.mode === 'challenge365' ? 'challenge365' : 'matrix';
  const todayKey = options.todayKey || getIstDateKey();
  const mentionPrefix =
    mentionMode === 'everyone' ? '@everyone ' : userId ? `<@${userId}> ` : '';
  const testPrefix = isTest ? '[TEST] ' : '';

  const mismatchCell = cells.find((cell) => cell.status === 'mismatch');
  if (mismatchCell) {
    const key = formatCellLabel(mismatchCell, mode);
    const expected = Number(mismatchCell.amount) || 0;
    const paid = Number(mismatchCell.actualAmount) || 0;
    const diff = paid - expected;
    const diffText =
      diff < 0
        ? `Short ₹${Math.abs(diff).toLocaleString('en-IN')}`
        : `Extra ₹${diff.toLocaleString('en-IN')}`;
    return `${mentionPrefix}${testPrefix}⚠️ **Gullak Mismatch Alert** — Mismatch on **${key}** — Expected ₹${expected.toLocaleString(
      'en-IN'
    )}, Paid ₹${paid.toLocaleString('en-IN')} (**${diffText}**)\nResolve now: ${GULLAK_URL}`;
  }

  let pendingCell = null;
  if (mode === 'challenge365') {
    const todayPending = cells.find(
      (cell) => cell.dateStr === todayKey && !cell.verified && Number(cell.amount) > 0
    );
    const earliestOverdue = cells
      .filter(
        (cell) =>
          cell.dateStr && cell.dateStr < todayKey && !cell.verified && Number(cell.amount) > 0
      )
      .sort((a, b) => a.dateStr.localeCompare(b.dateStr))[0];
    if (isTest) {
      pendingCell =
        todayPending ||
        earliestOverdue ||
        cells.find((cell) => !cell.verified && Number(cell.amount) > 0) ||
        cells.find((cell) => !cell.verified);
    } else {
      pendingCell = todayPending || earliestOverdue || null;
      if (!pendingCell) {
        return null;
      }
    }
  } else {
    pendingCell =
      cells.find((cell) => !cell.verified && Number(cell.amount) > 0) ||
      cells.find((cell) => !cell.verified);
  }

  if (!pendingCell) {
    const label = mode === 'challenge365' ? 'days' : 'cells';
    return `${mentionPrefix}${testPrefix}✅ **Digital Gullak** — All ${label} are verified!\nView tracker: ${GULLAK_URL}`;
  }

  const cellKey = formatCellLabel(pendingCell, mode);
  const formattedAmount = (Number(pendingCell.amount) || 0).toLocaleString('en-IN');
  const body = renderReminderTemplate(options.nagMessageTemplate, {
    cell: cellKey,
    amount: formattedAmount,
    url: GULLAK_URL,
  });

  return `${mentionPrefix}${testPrefix}${body}`;
}

async function sendDiscordWebhook(webhookUrl, content) {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content,
      allowed_mentions: { parse: ['users', 'everyone'] },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Discord webhook failed (${res.status})${errText ? `: ${errText.slice(0, 120)}` : ''}`);
  }
}

async function runGullakNagCheck() {
  if (mongoose.connection.readyState !== 1) return;

  const state = await GullakState.findOne();
  if (!state) return;

  const webhookUrl = (state.discordWebhookUrl || process.env.DISCORD_GULLAK_WEBHOOK_URL || '').trim();
  if (!webhookUrl) return;
  if (state.nagEnabled === false) return;

  const now = new Date();
  const todayIst = getIstDateKey(now);
  const { minutesOfDay } = getIstParts(now);
  if (state.nagPausedDate === todayIst) return;
  if (!isWithinNagWindow(minutesOfDay, state.nagStartTime, state.nagEndTime)) return;

  const mode = state.mode === 'challenge365' ? 'challenge365' : 'matrix';
  if (mode === 'challenge365' && state.challengeStartDate && todayIst < state.challengeStartDate) {
    console.log(`[Gullak Nag] Challenge starts on ${state.challengeStartDate}, skipping reminder.`);
    return;
  }

  const envInterval = Number(process.env.GULLAK_PING_INTERVAL_MIN);
  const configuredInterval = Number(state.nagIntervalMinutes);
  const intervalMin =
    Number.isFinite(configuredInterval) && configuredInterval >= 1
      ? Math.floor(configuredInterval)
      : Number.isFinite(envInterval) && envInterval >= 1
      ? Math.floor(envInterval)
      : 5;

  if (state.lastNagAt) {
    const elapsedMs = Date.now() - new Date(state.lastNagAt).getTime();
    if (elapsedMs < intervalMin * 60 * 1000 - 5000) {
      return;
    }
  }

  const cells = Array.isArray(state.cells) ? state.cells : [];
  const mismatchCell = cells.find((cell) => cell.status === 'mismatch');
  const verifiedToday = cells.some(
    (cell) =>
      cell.verified &&
      cell.status === 'verified' &&
      cell.completedAt &&
      getIstDateKey(new Date(cell.completedAt)) === todayIst
  );

  // Stop pinging only when there are NO mismatches AND today has a verified cell
  if (!mismatchCell && verifiedToday) return;
  if (mode === 'challenge365') {
    const hasPendingDue = cells.some(
      (c) => c.dateStr && c.dateStr <= todayIst && !c.verified && Number(c.amount) > 0
    );
    if (!mismatchCell && !hasPendingDue) return;
  } else if (!mismatchCell && !cells.some((c) => !c.verified)) {
    return;
  }

  const content = buildReminderContent(cells, false, {
    mode,
    todayKey: todayIst,
    discordUserId: state.discordUserId || process.env.DISCORD_USER_ID || '',
    mentionMode: state.mentionMode || 'user',
    nagMessageTemplate: state.nagMessageTemplate || DEFAULT_NAG_TEMPLATE,
  });
  if (!content) return;

  try {
    await sendDiscordWebhook(webhookUrl, content);
    state.lastNagAt = new Date();
    await state.save();
  } catch (err) {
    console.error('[Gullak Nag] Failed to send Discord webhook:', err.message);
  }
}

async function sendTestGullakReminder(
  state,
  overrideWebhookUrl = '',
  overrideUserId = '',
  overrideTemplate = ''
) {
  const webhookUrl = (
    overrideWebhookUrl ||
    state?.discordWebhookUrl ||
    process.env.DISCORD_GULLAK_WEBHOOK_URL ||
    ''
  ).trim();

  if (!webhookUrl) {
    const err = new Error('Discord Webhook URL is not configured.');
    err.status = 400;
    throw err;
  }

  const cells = Array.isArray(state?.cells) ? state.cells : [];
  const discordUserId = (
    overrideUserId ||
    state?.discordUserId ||
    process.env.DISCORD_USER_ID ||
    ''
  ).trim();
  const content = buildReminderContent(cells, true, {
    mode: state?.mode || 'matrix',
    todayKey: getIstDateKey(),
    discordUserId,
    mentionMode: state?.mentionMode || 'user',
    nagMessageTemplate: overrideTemplate || state?.nagMessageTemplate || DEFAULT_NAG_TEMPLATE,
  });
  await sendDiscordWebhook(webhookUrl, content);
}

function formatIstTimestamp(date = new Date()) {
  const formatted = date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${formatted} IST`;
}

function renderDepositTemplate(template, vars) {
  const raw = String(template || '').trim() || DEFAULT_DEPOSIT_TEMPLATE;
  return raw
    .replace(/\{day\}/gi, vars.day)
    .replace(/\{amount\}/gi, vars.amount)
    .replace(/\{method\}/gi, vars.method)
    .replace(/\{ref\}/gi, vars.ref)
    .replace(/\{done\}/gi, vars.done)
    .replace(/\{total\}/gi, vars.total)
    .replace(/\{saved\}/gi, vars.saved)
    .replace(/\{goal\}/gi, vars.goal)
    .replace(/\{time\}/gi, vars.time);
}

async function sendGullakDepositNotification({
  state = null,
  webhookUrl = '',
  depositMessageTemplate = '',
  cell = {},
  mode = 'matrix',
  amount = 0,
  expectedAmount = null,
  method = 'UPI',
  cashType = 'plain',
  serialNumber = '',
  ref = '',
  totals = {},
  isMismatch = false,
  isTest = false,
  throwOnError = false,
} = {}) {
  try {
    const targetUrl = String(
      webhookUrl || state?.discordWebhookUrl || process.env.DISCORD_GULLAK_WEBHOOK_URL || ''
    ).trim();
    if (!targetUrl) {
      if (throwOnError) {
        const err = new Error('Discord Webhook URL is not configured.');
        err.status = 400;
        throw err;
      }
      return;
    }

    const resolvedMode = mode === 'challenge365' ? 'challenge365' : 'matrix';
    const label = formatCellLabel(cell, resolvedMode);
    const paidNum = Number(amount) || 0;
    const expectedNum =
      expectedAmount !== null && expectedAmount !== undefined
        ? Number(expectedAmount) || 0
        : Number(cell?.amount) || 0;
    const diff = paidNum - expectedNum;
    const diffText =
      diff < 0
        ? `Short ₹${Math.abs(diff).toLocaleString('en-IN')}`
        : `Extra ₹${diff.toLocaleString('en-IN')}`;

    const amountStr = `₹${paidNum.toLocaleString('en-IN')}`;
    const isCash = String(method || '').toLowerCase() === 'cash';
    let methodStr = 'UPI';
    let refStr = '-';

    if (isCash) {
      const normalizedCashType = ['note', 'coin', 'plain'].includes(cashType)
        ? cashType
        : 'plain';
      methodStr = `Cash (${normalizedCashType})`;
      if (normalizedCashType === 'note') {
        refStr = String(serialNumber || ref || '').trim() || '-';
      } else {
        refStr = String(ref || '').trim().slice(0, 120) || '-';
      }
    } else {
      methodStr = 'UPI';
      refStr = String(ref || '').trim() || '-';
    }

    const doneCount = Number(totals?.doneCount) || 0;
    const totalCount = Number(totals?.totalCount) || 0;
    const verifiedTotal = Number(totals?.verifiedTotal) || 0;
    const goalTotal = Number(totals?.goalTotal) || 0;
    const savedStr = `₹${verifiedTotal.toLocaleString('en-IN')}`;
    const goalStr = `₹${goalTotal.toLocaleString('en-IN')}`;

    const now = new Date();
    const istTimestamp = formatIstTimestamp(now);
    const templateToUse =
      String(depositMessageTemplate || '').trim() ||
      String(state?.depositMessageTemplate || '').trim() ||
      DEFAULT_DEPOSIT_TEMPLATE;

    let description = renderDepositTemplate(templateToUse, {
      day: label,
      amount: amountStr,
      method: methodStr,
      ref: refStr,
      done: String(doneCount),
      total: String(totalCount),
      saved: savedStr,
      goal: goalStr,
      time: istTimestamp,
    });

    if (isMismatch) {
      description += `\n⚠️ Expected **₹${expectedNum.toLocaleString('en-IN')}** · **${diffText}**`;
    }

    const testPrefix = isTest ? '[TEST] ' : '';
    const embed = {
      title: isMismatch
        ? `${testPrefix}Gullak Deposit Mismatch — ${label}`
        : `${testPrefix}Gullak Deposit Verified — ${label}`,
      description: description.slice(0, 4096),
      url: GULLAK_URL,
      color: isMismatch ? 0xef4444 : 0x22c55e,
      timestamp: now.toISOString(),
    };

    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [embed] }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const msg = `Discord webhook failed (${res.status})${
        errText ? `: ${errText.slice(0, 120)}` : ''
      }`;
      if (throwOnError) {
        const err = new Error(msg);
        err.status = 502;
        throw err;
      }
      console.error(`[Gullak Notify] ${msg}`);
    }
  } catch (err) {
    if (throwOnError) throw err;
    console.error('[Gullak Notify] Failed to send Discord deposit notification:', err.message);
  }
}

async function sendTestGullakDepositNotification(
  state,
  overrideWebhookUrl = '',
  overrideTemplate = ''
) {
  const mode = state?.mode === 'challenge365' ? 'challenge365' : 'matrix';
  const isChallenge = mode === 'challenge365';
  const sampleCell = isChallenge
    ? { row: 1, col: 0, cellKey: 'D002', dayNumber: 2, dateStr: '2027-01-02', amount: 2 }
    : { row: 0, col: 0, amount: 500 };
  const sampleTotals = isChallenge
    ? { doneCount: 2, totalCount: 365, verifiedTotal: 3, goalTotal: 66795 }
    : { doneCount: 5, totalCount: 70, verifiedTotal: 2500, goalTotal: 20000 };

  await sendGullakDepositNotification({
    state,
    webhookUrl: overrideWebhookUrl,
    depositMessageTemplate: overrideTemplate,
    cell: sampleCell,
    mode,
    amount: sampleCell.amount,
    expectedAmount: sampleCell.amount,
    method: 'UPI',
    ref: '009181742524',
    totals: sampleTotals,
    isMismatch: false,
    isTest: true,
    throwOnError: true,
  });
}

let nagTask = null;

function startGullakNagJob() {
  if (nagTask) return nagTask;

  // Check every minute and enforce state.nagIntervalMinutes dynamically
  nagTask = cron.schedule(
    '* * * * *',
    () => {
      runGullakNagCheck().catch((err) => {
        console.error('[Gullak Nag] Unexpected check error:', err.message);
      });
    },
    {
      timezone: 'Asia/Kolkata',
    }
  );

  console.log('[Gullak Nag] Scheduler active (checks every 1 min against IST window & interval).');
  return nagTask;
}

module.exports = {
  DEFAULT_DEPOSIT_TEMPLATE,
  DEFAULT_NAG_TEMPLATE,
  getIstDateKey,
  renderDepositTemplate,
  runGullakNagCheck,
  sendGullakDepositNotification,
  sendTestGullakDepositNotification,
  sendTestGullakReminder,
  startGullakNagJob,
};

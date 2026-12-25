const cron = require('node-cron');
const mongoose = require('mongoose');
const GullakState = require('../models/GullakState');

const IST_OFFSET_MS = 330 * 60 * 1000;
const WINDOW_START_MIN = 21 * 60; // 21:00 IST
const WINDOW_END_MIN = 22 * 60 + 30; // 22:30 IST
const GULLAK_URL = 'https://eitherhub.vercel.app/gullak';

function getIstParts(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const dateKey = ist.toISOString().slice(0, 10); // YYYY-MM-DD
  const minutesOfDay = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return { dateKey, minutesOfDay };
}

function getIstDateKey(date = new Date()) {
  return getIstParts(date).dateKey;
}

function isWithinNagWindow(minutesOfDay) {
  return minutesOfDay >= WINDOW_START_MIN && minutesOfDay <= WINDOW_END_MIN;
}

async function runGullakNagCheck() {
  const webhookUrl = (process.env.DISCORD_GULLAK_WEBHOOK_URL || '').trim();
  if (!webhookUrl) return;
  if (mongoose.connection.readyState !== 1) return;

  const { dateKey, minutesOfDay } = getIstParts();
  if (!isWithinNagWindow(minutesOfDay)) return;

  const state = await GullakState.findOne();
  if (!state) return;
  if (state.nagEnabled === false) return;
  if (state.nagPausedDate === dateKey) return;

  const cells = Array.isArray(state.cells) ? state.cells : [];

  const mismatchCell = cells.find((cell) => cell.status === 'mismatch');
  const verifiedToday = cells.some(
    (cell) =>
      cell.verified &&
      cell.status === 'verified' &&
      cell.completedAt &&
      getIstDateKey(new Date(cell.completedAt)) === dateKey
  );

  // Stop pinging only when there are NO mismatches AND today has a verified cell
  if (!mismatchCell && verifiedToday) return;

  let content = '';
  if (mismatchCell) {
    const key = `R${mismatchCell.row + 1}:C${mismatchCell.col + 1}`;
    const expected = Number(mismatchCell.amount) || 0;
    const paid = Number(mismatchCell.actualAmount) || 0;
    const diff = paid - expected;
    const diffText =
      diff < 0
        ? `Short ₹${Math.abs(diff).toLocaleString('en-IN')}`
        : `Extra ₹${diff.toLocaleString('en-IN')}`;
    content = `⚠️ **Gullak Mismatch Alert** — Mismatch on **${key}** — Expected ₹${expected.toLocaleString(
      'en-IN'
    )}, Paid ₹${paid.toLocaleString('en-IN')} (**${diffText}**)\nResolve now: ${GULLAK_URL}`;
  } else {
    const pendingCell =
      cells.find((cell) => !cell.verified && Number(cell.amount) > 0) ||
      cells.find((cell) => !cell.verified);
    if (!pendingCell) return;

    const cellKey = `R${pendingCell.row + 1}:C${pendingCell.col + 1}`;
    const pendingAmount = Number(pendingCell.amount) || 0;
    content = `🔔 **Digital Gullak Reminder** — Today's deposit is still pending!\nNext cell: **${cellKey}** (**₹${pendingAmount.toLocaleString(
      'en-IN'
    )}**)\nVerify now: ${GULLAK_URL}`;
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });

    if (!res.ok) {
      console.error(`[Gullak Nag] Discord webhook failed with status ${res.status}`);
      return;
    }

    state.lastNagAt = new Date();
    await state.save();
  } catch (err) {
    console.error('[Gullak Nag] Failed to send Discord webhook:', err.message);
  }
}

let nagTask = null;

function startGullakNagJob() {
  if (nagTask) return nagTask;

  const rawInterval = Number(process.env.GULLAK_PING_INTERVAL_MIN);
  const intervalMin =
    Number.isFinite(rawInterval) && rawInterval >= 1 ? Math.floor(rawInterval) : 5;
  const cronExpr = intervalMin >= 60 ? '0 * * * *' : `*/${intervalMin} * * * *`;

  nagTask = cron.schedule(
    cronExpr,
    () => {
      runGullakNagCheck().catch((err) => {
        console.error('[Gullak Nag] Unexpected check error:', err.message);
      });
    },
    {
      timezone: 'Asia/Kolkata',
    }
  );

  console.log(
    `[Gullak Nag] Scheduled every ${intervalMin} min (21:00–22:30 IST). Webhook ${
      process.env.DISCORD_GULLAK_WEBHOOK_URL ? 'configured' : 'not set'
    }.`
  );
  return nagTask;
}

module.exports = {
  getIstDateKey,
  runGullakNagCheck,
  startGullakNagJob,
};

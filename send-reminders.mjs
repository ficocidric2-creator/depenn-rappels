import admin from 'firebase-admin';

const rawKey = process.env.FIREBASE_SERVICE_ACCOUNT.replace(/^﻿/, '').trim();
admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(rawKey)),
});
const db = admin.firestore();

const now = new Date();
const snap = await db.collection('users').get();
const messages = [];

// fenêtre de 6h après l'heure prévue : GitHub Actions ne garantit pas la
// fréquence du cron (retards de 1 à 4h observés), donc on rattrape les
// rappels en retard plutôt que de les rater. Gestion du passage de minuit incluse.
function inWindow(curMinutes, h, m) {
  let diff = curMinutes - (h * 60 + m);
  if (diff < 0) diff += 1440;
  return diff < 360;
}

for (const docSnap of snap.docs) {
  const d = docSnap.data();
  if (!d.pushToken) continue;

  const tzOffset = typeof d.tzOffset === 'number' ? d.tzOffset : 60; // défaut : Bénin (UTC+1)
  const local = new Date(now.getTime() + tzOffset * 60000);
  const curMinutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  const today = local.toISOString().slice(0, 10);
  const lastSent = d.lastSent || {};
  let changed = false;

  // Rappels de dépenses
  for (const t of d.reminderTimes || []) {
    const [h, m] = String(t).split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) continue;
    const key = `exp:${t}`;
    if (inWindow(curMinutes, h, m) && lastSent[key] !== today) {
      messages.push({
        to: d.pushToken,
        title: "💰 N'oublie pas tes dépenses",
        body: 'Prends 30 secondes pour noter tes dépenses du jour.',
        sound: 'default',
        channelId: 'reminders',
        priority: 'high',
      });
      lastSent[key] = today;
      changed = true;
    }
  }

  // Rappels d'habitudes (une entrée par habitude ayant un rappel programmé).
  // Rappel intelligent : on ne sonne pas si l'habitude est déjà cochée aujourd'hui.
  const habitLogs = d.habitLogs || {};
  for (const r of d.habitReminders || []) {
    if (!r || !r.time || !r.habitId) continue;
    if (habitLogs[`${r.habitId}_${today}`]) continue;
    const [h, m] = String(r.time).split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) continue;
    const key = `hab:${r.habitId}:${r.time}`;
    if (inWindow(curMinutes, h, m) && lastSent[key] !== today) {
      messages.push({
        to: d.pushToken,
        title: `${r.icon || '🎯'} ${r.label || 'Habitude'}`,
        body: "N'oublie pas de cocher ton habitude aujourd'hui !",
        sound: 'default',
        channelId: 'reminders',
        priority: 'high',
      });
      lastSent[key] = today;
      changed = true;
    }
  }

  if (changed) await docSnap.ref.set({ lastSent }, { merge: true });
}

console.log(`${messages.length} notification(s) à envoyer`);
for (let i = 0; i < messages.length; i += 100) {
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(messages.slice(i, i + 100)),
  });
  console.log(await res.text());
}

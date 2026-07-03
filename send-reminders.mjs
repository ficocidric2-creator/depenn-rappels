import admin from 'firebase-admin';

const rawKey = process.env.FIREBASE_SERVICE_ACCOUNT.replace(/^﻿/, '').trim();
admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(rawKey)),
});
const db = admin.firestore();

const now = new Date();
const snap = await db.collection('users').get();
const messages = [];

for (const docSnap of snap.docs) {
  const d = docSnap.data();
  if (!d.pushToken || !Array.isArray(d.reminderTimes) || d.reminderTimes.length === 0) continue;

  const tzOffset = typeof d.tzOffset === 'number' ? d.tzOffset : 60; // défaut : Bénin (UTC+1)
  const local = new Date(now.getTime() + tzOffset * 60000);
  const curMinutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  const today = local.toISOString().slice(0, 10);
  const lastSent = d.lastSent || {};
  let changed = false;

  for (const t of d.reminderTimes) {
    const [h, m] = String(t).split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) continue;
    // fenêtre de 6h après l'heure prévue : GitHub Actions ne garantit pas la
    // fréquence du cron (retards de 1 à 4h observés), donc on rattrape les
    // rappels en retard plutôt que de les rater ; lastSent évite les doublons.
    // Gestion du passage de minuit incluse.
    let diff = curMinutes - (h * 60 + m);
    if (diff < 0) diff += 1440;
    if (diff < 360 && lastSent[t] !== today) {
      messages.push({
        to: d.pushToken,
        title: "💰 N'oublie pas tes dépenses",
        body: 'Prends 30 secondes pour noter tes dépenses du jour.',
        sound: 'default',
        channelId: 'reminders',
        priority: 'high',
      });
      lastSent[t] = today;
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

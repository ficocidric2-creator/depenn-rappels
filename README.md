# depenn-rappels

Envoi des rappels quotidiens de l'app **Mes Dépenses** en notifications push.

Toutes les 10 minutes, GitHub Actions exécute `send-reminders.mjs` qui :
1. lit les horaires de rappel de chaque utilisateur dans Firestore (`users/{uid}` : `pushToken`, `reminderTimes`, `tzOffset`),
2. envoie une notification push via l'API d'Expo à ceux dont un rappel tombe dans la fenêtre courante,
3. marque le rappel comme envoyé (`lastSent`) pour ne pas l'envoyer deux fois le même jour.

La clé Firebase est stockée dans le secret `FIREBASE_SERVICE_ACCOUNT` du repo (jamais dans le code).

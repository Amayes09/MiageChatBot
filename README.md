# MAIA – Assistant Chatbot MIAGE Sorbonne

Chatbot étudiant basé sur RAG (Retrieval Augmented Generation) pour le M1 MIAGE IBI & SBI 2025-2026.

## Démarrage rapide

### 1. Backend

```bash
cd backend
npm install
npm start
```
→ Serveur sur **http://localhost:3000**

> La clé Gemini est déjà dans le fichier `.env`.

### 2. Frontend

```bash
cd frontend
npm install
npm start
```
→ App sur **http://localhost:4200**

## Architecture

```
Question étudiant
      │
      ▼
  Angular (4200)  ──POST /api/chat──►  Express (3000)
                                             │
                                        RAG: cherche les
                                        chunks pertinents
                                        dans schedule.json
                                             │
                                        Injecte le contexte
                                        dans le prompt
                                             │
                                        Gemini 2.0 Flash
                                             │
                                        ◄── Réponse ──
```

## Structure des fichiers

```
backend/
├── .env                  ← Clé API Gemini (ne pas commiter !)
├── server.js             ← Serveur Express + moteur RAG
├── package.json
└── data/
    └── schedule.json     ← Données EDT parsées depuis le vrai Excel

frontend/
├── src/
│   ├── app/
│   │   ├── app.component.ts
│   │   ├── app.config.ts
│   │   ├── components/chat/  ← Interface du chatbot
│   │   └── services/chat.service.ts
│   ├── index.html
│   ├── main.ts
│   └── styles.scss
├── angular.json
└── package.json
```

## Ajouter des données

Pour mettre à jour l'emploi du temps ou ajouter des infos :
- Modifier `backend/data/schedule.json`
- Relancer le backend (`npm start`)

---
*AMIAGE – Association Étudiante MIAGE Sorbonne Université*

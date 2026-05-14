require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const fetch   = require('node-fetch');
const fs      = require('fs');
const path    = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;
const KEY  = process.env.GROQ_API_KEY;

app.use(cors({ origin: ['http://localhost:4200', 'http://127.0.0.1:4200'] }));
app.use(express.json());

// ── Chargement du JSON ────────────────────────────────────────────────────────
const edt = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'data', 'schedule.json'), 'utf-8')
);

// ── Construction des chunks RAG ───────────────────────────────────────────────
function buildChunks(d) {
  const chunks = [];

  // 1. Informations générales
  chunks.push({
    id: 'general',
    kw: ['miage', 'sorbonne', 'master', 'm1', 'ibi', 'sbi', 'salle', 'horaire', 'groupe', 'filiere', 'formation'],
    text: `M1 MIAGE – Sorbonne Universite, annee ${d.annee}.
Filiere IBI (${d.filiere_ibi}) : salle ${d.salle_ibi}.
Filiere SBI (${d.filiere_sbi}) : salle ${d.salle_sbi}.
Horaires : matin ${d.horaire_matin}, apres-midi ${d.horaire_aprem}.`
  });

  // 2. Calendrier des sessions
  const overview = d.sessions.map(s =>
    `  ${s.nom} : ${s.periode} (${s.cours.length} jours)`
  ).join('\n');
  chunks.push({
    id: 'sessions_overview',
    kw: ['session', 'calendrier', 'planning', 'semestre', 'dates', 'rentree', 'periode'],
    text: `Calendrier des sessions M1 MIAGE ${d.annee} :\n${overview}`
  });

  // 3. Detail de chaque session (jour par jour)
  for (const s of d.sessions) {
    if (!s.cours.length) continue;
    const lines = s.cours.map(c => {
      const im = c.ibi_matin || '-';
      const ia = c.ibi_aprem || '-';
      const sm = c.sbi_matin || '-';
      const sa = c.sbi_aprem || '-';
      let l = `  ${c.jour} ${c.date} | IBI matin: ${im} | IBI aprem: ${ia} | SBI matin: ${sm} | SBI aprem: ${sa}`;
      if (c.note) l += ` [${c.note}]`;
      return l;
    }).join('\n');

    const courseKw = s.cours.flatMap(c =>
      [c.ibi_matin, c.ibi_aprem, c.sbi_matin, c.sbi_aprem]
        .filter(Boolean).map(x => x.toLowerCase().slice(0, 20))
    );

    chunks.push({
      id: `session_${s.nom.replace(/\s+/g, '_')}`,
      kw: [
        s.nom.toLowerCase(),
        s.periode.toLowerCase(),
        ...s.cours.map(c => c.jour.toLowerCase()),
        ...s.cours.map(c => c.date),
        ...courseKw
      ],
      text: `${s.nom} – ${s.periode} :\n${lines}`
    });
  }

  // 4. Matieres S1
  const s1 = d.matieres.filter(m => m.semestre === 'S1');
  if (s1.length) {
    chunks.push({
      id: 'matieres_s1',
      kw: ['semestre 1', 's1', 'matiere', 'cours', 'module', 'programme', 'ue',
           ...s1.flatMap(m => [m.code.toLowerCase(), m.nom.toLowerCase().split(' ')[0]])],
      text: `Matieres Semestre 1 :\n${s1.map(m =>
        `  ${m.code} : ${m.nom} | ${m.cm_h}h CM + ${m.td_h}h TD | IBI: ${m.ens_ibi || 'N/A'} | SBI: ${m.ens_sbi || 'N/A'}`
      ).join('\n')}`
    });
  }

  // 5. Matieres S2
  const s2 = d.matieres.filter(m => m.semestre === 'S2');
  if (s2.length) {
    chunks.push({
      id: 'matieres_s2',
      kw: ['semestre 2', 's2', 'matiere', 'cours', 'module', 'programme', 'ue',
           ...s2.flatMap(m => [m.code.toLowerCase(), m.nom.toLowerCase().split(' ')[0]])],
      text: `Matieres Semestre 2 :\n${s2.map(m =>
        `  ${m.code} : ${m.nom} | ${m.cm_h}h CM + ${m.td_h}h TD | IBI: ${m.ens_ibi || 'N/A'} | SBI: ${m.ens_sbi || 'N/A'}`
      ).join('\n')}`
    });
  }

  // 6. Partiels / examens
  const exams = [];
  for (const s of d.sessions) {
    for (const c of s.cours) {
      const all = [c.ibi_matin, c.ibi_aprem, c.sbi_matin, c.sbi_aprem, c.note].join(' ');
      if (/partiel|examen|soutenance/i.test(all)) {
        exams.push(`  ${c.jour} ${c.date} (${s.nom}) | IBI: ${c.ibi_matin || '-'} / ${c.ibi_aprem || '-'} | SBI: ${c.sbi_matin || '-'} / ${c.sbi_aprem || '-'}`);
      }
    }
  }
  if (exams.length) {
    chunks.push({
      id: 'partiels',
      kw: ['partiel', 'examen', 'controle', 'evaluation', 'soutenance', 'note', 'exam'],
      text: `Jours de partiels et soutenances :\n${exams.join('\n')}`
    });
  }

  return chunks;
}

const CHUNKS = buildChunks(edt);
console.log(`📚 ${CHUNKS.length} chunks RAG construits`);

// ── Recherche RAG ─────────────────────────────────────────────────────────────
function search(query, topK = 4) {
  const q = query.toLowerCase();
  const words = q.split(/\s+/).filter(w => w.length > 2);

  return CHUNKS
    .map(chunk => {
      let score = 0;
      const body = chunk.text.toLowerCase();
      for (const kw of chunk.kw) {
        if (q.includes(kw))                                    score += 4;
        else if (words.some(w => kw.includes(w)))              score += 2;
      }
      for (const w of words) {
        const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
        score += (body.match(re) || []).length * 0.5;
      }
      return { chunk, score };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(x => x.chunk);
}

// ── Endpoint /api/chat ────────────────────────────────────────────────────────
app.post('/api/chat', async (req, res) => {
  if (!KEY) {
    return res.status(500).json({ error: 'Cle API Groq manquante dans le fichier .env (GROQ_API_KEY)' });
  }

  const { message, history = [] } = req.body;
  if (!message) return res.status(400).json({ error: 'Message manquant.' });

  const hits    = search(message);
  const context = hits.length
    ? hits.map(c => c.text).join('\n\n---\n\n')
    : 'Aucune information trouvee pour cette question.';

  const system = `Tu es MAIA, l'assistante virtuelle de l'AMIAGE (association etudiante MIAGE Sorbonne).
Tu reponds aux questions des etudiants du M1 MIAGE en te basant UNIQUEMENT sur le contexte fourni.

Regles :
- Reponds toujours en francais, de facon amicale et precise.
- Si la reponse n'est pas dans le contexte, dis-le honnetement.
- Pour l'emploi du temps : precise toujours le groupe (IBI / SBI), le creneau (matin 9h30-12h30 ou apres-midi 14h-17h) et la date.
- IBI = salle C1401, SBI = salle C1410.

CONTEXTE :
${context}`;

  const contents = [
    ...history.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    })),
    { role: 'user', parts: [{ text: message }] }
  ];

  try {
    // Format messages for Groq (OpenAI-compatible)
    const messages = [
      { role: 'system', content: system },
      ...history.map(m => ({ role: m.role, content: m.content })),
      { role: 'user', content: message }
    ];

    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${KEY}`
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages,
        temperature: 0.2,
        max_tokens: 1024
      })
    });

    if (!r.ok) {
      const err = await r.json();
      return res.status(r.status).json({ error: `Erreur Groq : ${err.error?.message || r.status}` });
    }

    const data   = await r.json();
    const answer = data.choices?.[0]?.message?.content
                   || 'Desole, je n\'ai pas pu repondre.';

    res.json({ answer, sources: hits.map(c => c.id) });

  } catch (e) {
    res.status(500).json({ error: `Erreur serveur : ${e.message}` });
  }
});

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    annee: edt.annee,
    chunks: CHUNKS.length,
    jours: edt.sessions.reduce((n, s) => n + s.cours.length, 0),
    groq: !!KEY
  });
});

app.listen(PORT, () => {
  console.log(`\n🎓 MIAGE Chatbot – ${edt.annee}`);
  console.log(`🚀 http://localhost:${PORT}`);
  console.log(`🔑 Groq   : ${KEY ? '✅' : '❌ manquante'}\n`);
});

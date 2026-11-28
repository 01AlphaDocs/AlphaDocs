// Vercel serverless function — /api/upload.js
// Recebe o HTML do viewer via POST, faz upload server-side pro 0x0.st (sem CORS)
// Retorna JSON: { url: "https://..." } ou { error: "..." }

export default async function handler(req, res) {
  // CORS — permite qualquer origem (o próprio site Vercel vai chamar)
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') { res.status(200).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }

  try {
    // Lê o body como texto (HTML do viewer)
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const html = Buffer.concat(chunks).toString('utf-8');

    if (!html || html.length < 100) {
      res.status(400).json({ error: 'HTML vazio ou muito curto' }); return;
    }

    // Tenta 0x0.st
    try {
      const { FormData, Blob } = await import('formdata-node');
      const fd = new FormData();
      fd.append('file', new Blob([html], { type: 'text/html' }), 'cnh.html');

      const r = await fetch('https://0x0.st', { method: 'POST', body: fd });
      if (r.ok) {
        const url = (await r.text()).trim();
        if (url.startsWith('http')) { res.status(200).json({ url }); return; }
      }
    } catch (e) { console.warn('0x0.st falhou:', e.message); }

    // Tenta paste.rs
    try {
      const r = await fetch('https://paste.rs/', {
        method: 'POST',
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
        body: html
      });
      if (r.ok) {
        const url = (await r.text()).trim();
        if (url.startsWith('http')) { res.status(200).json({ url }); return; }
      }
    } catch (e) { console.warn('paste.rs falhou:', e.message); }

    res.status(502).json({ error: 'Todos os serviços de upload falharam' });

  } catch (err) {
    console.error('Handler error:', err);
    res.status(500).json({ error: err.message });
  }
}

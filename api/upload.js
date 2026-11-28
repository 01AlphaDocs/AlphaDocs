export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.status(200).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }

  const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
  if (!GITHUB_TOKEN) { res.status(500).json({ error: 'GITHUB_TOKEN não configurado' }); return; }

  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const html = Buffer.concat(chunks).toString('utf-8');
    if (!html || html.length < 100) { res.status(400).json({ error: 'HTML vazio' }); return; }

    const gistRes = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers: {
        'Authorization': 'token ' + GITHUB_TOKEN,
        'Content-Type': 'application/json',
        'User-Agent': 'AlphaDocs-CNH'
      },
      body: JSON.stringify({
        description: 'CNH Viewer',
        public: true,
        files: { 'cnh.html': { content: html } }
      })
    });

    if (!gistRes.ok) {
      const err = await gistRes.text();
      res.status(502).json({ error: 'GitHub: ' + gistRes.status + ' ' + err.slice(0,100) });
      return;
    }

    const gist = await gistRes.json();
    const url = `https://htmlpreview.github.io/?https://gist.githubusercontent.com/raw/${gist.id}/cnh.html`;
    res.status(200).json({ url });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

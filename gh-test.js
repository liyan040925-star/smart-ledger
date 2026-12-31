const TOKEN = '_dFwlApmjdDGPFBueeZSL5si8nQWqlv0Gk6o9';
async function test(label, headers) {
  try {
    const r = await fetch('https://api.github.com/user', { headers });
    const j = await r.json();
    console.log(label, '->', r.status, j.login || j.message);
  } catch(e) { console.log(label, 'ERR', e.message); }
}
(async () => {
  await test('token 前缀', { 'Authorization': 'token ' + TOKEN, 'Accept': 'application/vnd.github+json' });
  await test('Bearer', { 'Authorization': 'Bearer ' + TOKEN, 'Accept': 'application/vnd.github+json' });
  const basic = 'Basic ' + Buffer.from('liyan040925-star:' + TOKEN).toString('base64');
  await test('Basic auth', { 'Authorization': basic, 'Accept': 'application/vnd.github+json' });
})();

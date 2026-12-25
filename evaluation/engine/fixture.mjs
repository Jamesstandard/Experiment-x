import http from 'node:http';
export function startFixture(port = 0) {
  const srv = http.createServer((req, res) => {
    if (req.url === '/file.txt') {
      const body = 'Astra download test\n'.repeat(200);
      res.writeHead(200, { 'content-type': 'text/plain', 'content-disposition': 'attachment; filename="report.txt"', 'content-length': Buffer.byteLength(body) });
      return res.end(body);
    }
    if (req.url === '/frame') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<p>inside frame</p>'); }
    if (req.url.startsWith('/data')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><html><head><title>Eval page</title></head><body>
      <h1>Eval</h1>
      <form onsubmit="return false"><label>Search terms <input id="q" name="q" type="text"></label>
      <button id="go" type="button" onclick="document.getElementById('out').textContent='Clicked: '+document.getElementById('q').value">Search</button></form>
      <p id="out">idle</p>
      <a id="dl" href="/file.txt">Download report</a>
      <iframe src="/frame" title="child"></iframe>
      <script>fetch('http://localhost:${srv.address()?.port ?? 0}/data').then(r=>r.text()).then(t=>document.getElementById('out').dataset.fetch=t).catch(()=>document.getElementById('out').dataset.fetch='blocked');</script>
      <script>fetch('http://127.0.0.1:1/x').catch(()=>{document.body.dataset.thirdParty='blocked'});</script>
    </body></html>`);
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r({ url: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((z) => srv.close(z)) })));
}

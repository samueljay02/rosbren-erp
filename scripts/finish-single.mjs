// Adds the connection block + inline favicon to the single-file build.
import fs from 'node:fs';
const f = 'dist-single/index.html';
let html = fs.readFileSync(f, 'utf8');
const favicon = 'data:image/svg+xml;base64,' + fs.readFileSync('public/favicon.svg').toString('base64');
html = html.replace(/<link rel="icon"[^>]*>/, `<link rel="icon" type="image/svg+xml" href="${favicon}" />`);
const config = `
    <!-- ================================================================
         ROSBREN ERP — CONNECTION SETTINGS
         Paste your two values from Supabase → Project Settings → API.
         (The anon key is designed to be public; never paste the service_role/secret key.)
         ================================================================ -->
    <script>
      window.ROSBREN_CONFIG = {
        supabaseUrl: "PASTE_YOUR_SUPABASE_URL_HERE",
        supabaseAnonKey: "PASTE_YOUR_ANON_KEY_HERE"
      };
    </script>
`;
html = html.replace('<head>', '<head>' + config);
fs.writeFileSync(f, html);
console.log('dist-single/index.html', (html.length / 1024).toFixed(0) + ' KB');

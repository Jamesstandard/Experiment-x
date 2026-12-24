# Astra egress proxy

Vercel project: `astra-egress-proxy` (team `jamesstandards-projects`, project id `prj_clz5ELijLANXy4Z7OFOCifXUnd7i`).

Deploy from this folder with the Vercel CLI:

    cd deploy/egress
    npx vercel link --project astra-egress-proxy --scope jamesstandards-projects
    npx vercel deploy --prod

The function is served at `/api/browse?url=...`.

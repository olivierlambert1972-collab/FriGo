// Envoie les rappels dus. Appelée toutes les 10 minutes par la base, avec un secret partagé.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { rappels } from './regles.js';

const env = (k: string) => Deno.env.get(k)!;
Deno.serve(async req => {
  if (!env('RAPPELS_SECRET') || req.headers.get('x-secret') !== env('RAPPELS_SECRET')) return new Response('non', { status: 401 });
  webpush.setVapidDetails(env('VAPID_SUJET'), env('VAPID_PUBLIQUE'), env('VAPID_PRIVEE'));
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  const jour = `${p.year}-${p.month}-${p.day}`, heure = `${p.hour}:${p.minute}`;
  const lire = async (q: any) => { const { data, error } = await q; if (error) throw error; return data; };
  const abos = await lire(sb.from('abonnements').select('*')), membres = await lire(sb.from('membres').select('*').order('ordre'));
  let envoyes = 0;
  for (const famille of new Set(membres.map((m: any) => m.famille))) {
    const siens = membres.filter((m: any) => m.famille === famille), items = new Map();
    for (let de = 0; ; de += 1000) {
      const l = await lire(sb.from('items').select('id,genre,data,supprime').eq('famille', famille).order('id').range(de, de + 999));
      for (const i of l) items.set(i.id, i);
      if (l.length < 1000) break;
    }
    for (const m of siens) {
      const appareils = abos.filter((a: any) => a.membre === m.id);
      if (!appareils.length) continue;
      for (const r of rappels({ membres: siens, items }, m.id, jour, heure)) {
        const { error } = await sb.from('envois').insert({ cle: r.cle });
        if (error) continue; // déjà envoyé
        const reussites = await Promise.all(appareils.map(async (a: any) => {
          try { await webpush.sendNotification({ endpoint: a.endpoint, keys: a.cles }, JSON.stringify(r), { TTL: 7200 }); return true; }
          catch (e: any) { if (e.statusCode === 404 || e.statusCode === 410) await sb.from('abonnements').delete().eq('endpoint', a.endpoint); return false; }
        }));
        if (reussites.some(Boolean)) envoyes++; else await sb.from('envois').delete().eq('cle', r.cle);
      }
    }
  }
  return Response.json({ jour, heure, envoyes });
});

// Clausura de Posgrados SECIM 2027 — page behaviour
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const EVENT_DATE = new Date('2027-05-16T10:00:00-06:00').getTime();
  const CAPACITY = 200;
  const ALREADY_TAKEN = 128; // example data
  const MAX_COMPANIONS = 3; // 3 acompañantes + el egresado

  // ---------- Base de datos (Supabase) ----------
  // Pega aquí la Project URL y la clave pública (anon / publishable) del proyecto.
  // NUNCA pongas aquí la clave service_role. Vacías = modo de prueba, sin base de datos.
  const SUPABASE_URL = 'https://gnbxsbhtgcshhcpmmrts.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_Utk3XzS7fVJ2qVztgMApUQ_9u9rMYre';
  const sb = SUPABASE_URL && SUPABASE_KEY && window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } })
    : null;
  const rpc = async (fn, args) => {
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) throw error;
    return data;
  };

  // Egresados de ejemplo para el modo de prueba (con base de datos se usa la tabla egresados)
  const PEOPLE = [
    { mat: 'SEC-2025-0142', name: 'Ana Gómez Ruiz', prog: 'Maestría en Administración de los Servicios de Enfermería' },
    { mat: 'SEC-2025-0217', name: 'Luis Pérez Morales', prog: 'Doctorado en Alta Dirección de los Servicios de Enfermería' },
    { mat: 'SEC-2025-0309', name: 'Karla Díaz Torres', prog: 'Especialidad en Fisiopatología del Pie Diabético' }
  ];

  const FAQS = [
    ['¿Cuántas personas pueden acompañarme?', 'Puedes registrar hasta 3 acompañantes, así que serán 4 personas contigo. Escribe el nombre de cada uno para que aparezcan en la lista de acceso. Si vas solo o con menos personas, esos lugares quedan libres para otros egresados.'],
    ['¿Hay lugares accesibles?', 'Sí. Al confirmar puedes indicar si tú o alguno de tus acompañantes prefiere un lugar accesible: sin escalones, cerca de la entrada o con espacio para silla de ruedas. Nuestro equipo lo tendrá listo y les ayudará a llegar a su lugar.'],
    ['¿Qué necesito para entrar?', 'Solo tu pase digital con código QR. Guárdalo en tu celular o en tu Wallet y muéstralo en la entrada.'],
    ['¿Hasta cuándo puedo confirmar?', 'La confirmación cierra el [FECHA LÍMITE]. Te enviaremos recordatorios antes de esa fecha.'],
    ['¿Me equivoqué en mis datos, qué hago?', 'Antes de confirmar puedes corregirlos. Tu nombre aparecerá tal como lo registres en tu pase.']
  ];

  const state = {
    query: '', person: null, searched: false, companions: 2, confirmed: false, saving: false, faq: 0,
    cupo: CAPACITY, ocupados: ALREADY_TAKEN // lugares ocupados por los demás
  };

  // ---------- Sparks ----------
  const sparks = $('sparks');
  for (let i = 0; i < 14; i++) {
    const s = document.createElement('span');
    const size = 3 + (i % 4) * 2;
    s.className = 'spark';
    s.style.left = ((i * 37) % 100) + '%';
    s.style.width = s.style.height = size + 'px';
    s.style.animationDuration = (7 + (i % 5) * 2) + 's';
    s.style.animationDelay = ((i * 1.3) % 9) + 's';
    sparks.appendChild(s);
  }

  // ---------- Countdown ----------
  const pad = (n) => String(n).padStart(2, '0');
  const cd = {};
  document.querySelectorAll('[data-cd]').forEach((el) => { cd[el.dataset.cd] = el; });
  function tick() {
    const d = Math.max(0, Math.floor((EVENT_DATE - Date.now()) / 1000));
    cd.d.textContent = String(Math.floor(d / 86400));
    cd.h.textContent = pad(Math.floor((d % 86400) / 3600));
    cd.m.textContent = pad(Math.floor((d % 3600) / 60));
    cd.s.textContent = pad(d % 60);
  }
  tick();
  setInterval(tick, 1000);

  // ---------- QR (decorative pattern seeded by matrícula) ----------
  const qrEl = $('qr');
  const cells = [];
  for (let i = 0; i < 441; i++) { const c = document.createElement('div'); qrEl.appendChild(c); cells.push(c); }
  function finder(x, y) {
    for (const [ox, oy] of [[0, 0], [14, 0], [0, 14]]) {
      const fx = x - ox, fy = y - oy;
      if (fx >= 0 && fx < 7 && fy >= 0 && fy < 7) {
        return (fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4)) ? 1 : 0;
      }
      if (fx >= -1 && fx <= 7 && fy >= -1 && fy <= 7) return 0;
    }
    return -1;
  }
  function drawQr(key) {
    let r = key.split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const rnd = () => { r = (r * 1103515245 + 12345) >>> 0; return (r >>> 16) & 1; };
    let i = 0;
    for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
      const f = finder(x, y);
      cells[i++].style.background = (f === -1 ? rnd() : f) ? '#000054' : '#ffffff';
    }
  }

  // ---------- RSVP ----------
  // Busca al egresado en la base de datos (o en los datos de ejemplo)
  let searchSeq = 0;
  let searchTimer = 0;
  async function buscar(q) {
    const seq = ++searchSeq;
    let person = null;
    let fallo = false;
    if (sb) {
      try {
        const r = (await rpc('buscar_egresado', { q }))[0];
        person = r ? { mat: r.matricula, name: r.nombre, prog: r.programa } : null;
      } catch (e) { fallo = true; }
    } else {
      const t = q.toLowerCase();
      person = PEOPLE.find((p) => p.mat.toLowerCase().includes(t) || p.name.toLowerCase().includes(t)) || null;
    }
    if (seq !== searchSeq) return; // llegó una búsqueda más reciente
    state.person = person;
    state.searched = true;
    $('not-found').textContent = fallo
      ? 'No pudimos conectar para buscar tu matrícula. Revisa tu conexión e inténtalo de nuevo.'
      : 'No encontramos esa matrícula. Revisa que esté bien escrita o escribe tu nombre completo.';
    render();
  }

  // Un bloque por acompañante: nombre y si prefiere un lugar accesible.
  const guestList = $('guest-list');
  const guests = [];
  for (let n = 1; n <= MAX_COMPANIONS; n++) {
    const box = document.createElement('fieldset');
    box.className = 'guest';
    box.innerHTML =
      '<legend class="guest__head">Acompañante ' + n + '</legend>' +
      '<label class="sr" for="guest-name-' + n + '">Nombre completo del acompañante ' + n + '</label>' +
      '<input class="guest__name" id="guest-name-' + n + '" type="text" autocomplete="off" placeholder="Nombre completo">' +
      '<label class="switch"><input type="checkbox" class="guest__access">' +
      '<span class="switch__ui" aria-hidden="true"></span>' +
      '<span class="switch__text">Le gustaría un lugar accesible</span></label>';
    guestList.appendChild(box);
    const name = box.querySelector('.guest__name');
    const access = box.querySelector('.guest__access');
    name.addEventListener('input', () => { name.removeAttribute('aria-invalid'); state.confirmed = false; render(); });
    access.addEventListener('change', () => { state.confirmed = false; render(); });
    guests.push({ box, name, access });
  }
  $('me-access').addEventListener('change', () => { state.confirmed = false; render(); });
  ['consent-access', 'consent-guests'].forEach((id) => $(id).addEventListener('change', () => { state.confirmed = false; render(); }));

  const activeGuests = () => guests.slice(0, state.companions);
  const anyAccess = () => $('me-access').checked || activeGuests().some((g) => g.access.checked);
  // Casillas de consentimiento que aplican y si están marcadas
  const consentimientos = () => [
    anyAccess() && $('consent-access'),
    state.companions > 0 && $('consent-guests')
  ].filter(Boolean);
  const consentOk = () => consentimientos().every((c) => c.checked);

  // Guarda la confirmación en la base de datos (tabla confirmaciones); la lista de acceso
  // para Lealit se exporta desde la vista lista_de_acceso en Supabase.
  async function guardarRegistro(person) {
    const registro = {
      matricula: person.mat,
      egresado: person.name,
      programa: person.prog,
      lugarAccesible: $('me-access').checked,
      acompanantes: activeGuests().map((g) => ({ nombre: g.name.value.trim(), lugarAccesible: g.access.checked })),
      confirmadoEn: new Date().toISOString()
    };
    if (sb) {
      const res = await rpc('confirmar_asistencia', {
        p_matricula: registro.matricula,
        p_lugar_accesible: registro.lugarAccesible,
        p_acompanantes: registro.acompanantes.map((a) => ({ nombre: a.nombre, lugar_accesible: a.lugarAccesible })),
        p_consentimiento: consentOk()
      });
      state.cupo = res.cupo;
      state.ocupados = res.ocupados - res.personas;
    }
    try { localStorage.setItem('secim-rsvp-' + person.mat, JSON.stringify(registro)); } catch (e) { /* sin almacenamiento */ }
    document.dispatchEvent(new CustomEvent('rsvp:confirmado', { detail: registro }));
    return registro;
  }

  let lastQrKey = '';
  function render() {
    const person = state.person;

    $('found').hidden = !person;
    $('not-found').hidden = !(state.searched && !person);
    if (person) {
      $('found-initials').textContent = person.name.split(' ').slice(0, 2).map((w) => w[0]).join('');
      $('found-name').textContent = person.name;
      $('found-prog').textContent = person.prog;
      $('found-mat').textContent = person.mat;
    }

    $('companions').textContent = state.companions;
    $('less').disabled = state.companions <= 0;
    $('more').disabled = state.companions >= MAX_COMPANIONS;

    const taken = Math.min(state.cupo, state.ocupados + (state.confirmed ? 1 + state.companions : 0));
    $('seats-left').textContent = state.cupo - taken;
    $('seats-fill').style.width = Math.round((taken / state.cupo) * 100) + '%';
    $('seats-note').textContent = sb ? 'Cupo del recinto: ' + state.cupo + ' lugares' : 'Cupo de ejemplo: ' + state.cupo + ' lugares';

    $('confirm').disabled = state.saving;
    $('confirm').textContent = state.saving ? 'Guardando tu confirmación…' : state.confirmed
      ? '¡Listo! Tu pase está confirmado'
      : (person ? 'Confirmar asistencia y generar mi pase' : 'Busca tu matrícula para continuar');

    $('pass-name').textContent = person ? person.name : 'Tu nombre aquí';
    $('pass-prog').textContent = person ? person.prog : 'Tu programa de posgrado';
    $('pass-people').textContent = String(1 + state.companions);
    $('stamp').hidden = !state.confirmed;

    guests.forEach((g, i) => { g.box.hidden = i >= state.companions; });
    const names = activeGuests().map((g) => g.name.value.trim()).filter(Boolean);
    $('pass-guests').hidden = names.length === 0;
    $('pass-guests').textContent = 'Con: ' + names.join(', ');
    $('pass-access').hidden = !anyAccess();
    if (!activeGuests().some((g) => !g.name.value.trim())) $('guests-error').hidden = true;
    $('consent-access-wrap').hidden = !anyAccess();
    $('consent-guests-wrap').hidden = state.companions === 0;
    if (consentOk()) $('consent-error').hidden = true;

    const key = person ? person.mat : 'SECIM2027';
    if (key !== lastQrKey) { drawQr(key); lastQrKey = key; }
  }

  $('busca').addEventListener('input', (e) => {
    const q = e.target.value.trim();
    state.confirmed = false;
    $('rsvp-error').hidden = true;
    clearTimeout(searchTimer);
    if (q.length < 3) { searchSeq++; state.person = null; state.searched = false; render(); return; }
    searchTimer = setTimeout(() => buscar(q), sb ? 300 : 0);
  });  $('less').addEventListener('click', () => { state.companions = Math.max(0, state.companions - 1); state.confirmed = false; render(); });
  $('more').addEventListener('click', () => {
    state.companions = Math.min(MAX_COMPANIONS, state.companions + 1);
    state.confirmed = false;
    render();
    guests[state.companions - 1].name.focus();
  });
  $('rsvp-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.saving) return;
    const person = state.person;
    $('rsvp-error').hidden = true;
    if (!person) { state.confirmed = false; render(); $('busca').focus(); return; }
    const missing = activeGuests().filter((g) => !g.name.value.trim());
    missing.forEach((g) => g.name.setAttribute('aria-invalid', 'true'));
    if (missing.length) {
      state.confirmed = false;
      render();
      $('guests-error').hidden = false;
      missing[0].name.focus();
      return;
    }
    const sinMarcar = consentimientos().filter((c) => !c.checked);
    if (sinMarcar.length) {
      state.confirmed = false;
      render();
      $('consent-error').hidden = false;
      sinMarcar[0].focus();
      return;
    }
    state.saving = true;
    render();
    try {
      await guardarRegistro(person);
      state.confirmed = true;
    } catch (err) {
      const msg = String((err && err.message) || '');
      $('rsvp-error').textContent = msg.includes('sin_cupo')
        ? 'Ya no quedan lugares suficientes para ese número de personas. Prueba con menos acompañantes.'
        : msg.includes('falta_consentimiento')
          ? 'Marca las casillas de consentimiento para continuar.'
          : 'No pudimos guardar tu confirmación. Revisa tu conexión e inténtalo de nuevo.';
      $('rsvp-error').hidden = false;
    }
    state.saving = false;
    render();
  });

  // ---------- FAQ ----------
  const list = $('faq-list');
  function renderFaq() {
    list.innerHTML = '';
    FAQS.forEach(([q, a], i) => {
      const open = state.faq === i;
      const item = document.createElement('div');
      item.className = 'faq__item';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'faq__q';
      btn.id = 'faq-q-' + i;
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-controls', 'faq-a-' + i);
      btn.append(q);
      const icon = document.createElement('span');
      icon.className = 'faq__icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '+';
      btn.appendChild(icon);
      btn.addEventListener('click', () => { state.faq = open ? -1 : i; renderFaq(); document.getElementById('faq-q-' + i).focus(); });
      item.appendChild(btn);
      if (open) {
        const ans = document.createElement('div');
        ans.className = 'faq__a';
        ans.id = 'faq-a-' + i;
        ans.textContent = a;
        item.appendChild(ans);
      }
      list.appendChild(item);
    });
  }

  // ---------- "Cómo llegar": rutas en Google Maps ----------
  // Lugares turísticos: ruta desde Tuxtla Gutiérrez. Sede: ruta desde la ubicación del visitante.
  const ORIGEN_TURISMO = 'Tuxtla Gutiérrez, Chiapas';
  document.querySelectorAll('a[data-destino]').forEach((a) => {
    const destino = a.dataset.destino.trim();
    if (!destino || destino.includes('[')) {
      // Dirección aún no definida: el botón se queda en la sección y no abre Maps.
      a.removeAttribute('target');
      return;
    }
    const params = new URLSearchParams({ api: '1', destination: destino, travelmode: 'driving' });
    if (a.closest('.place-detail')) params.set('origin', ORIGEN_TURISMO);
    a.href = 'https://www.google.com/maps/dir/?' + params.toString();
    a.setAttribute('aria-label', 'Cómo llegar a ' + destino + ' (abre Google Maps)');
  });

  // ---------- Agregar al calendario ----------
  // Usa la misma hora que la cuenta regresiva (EVENT_DATE). Cambia EVENT_HOURS si la ceremonia dura más.
  const EVENT_HOURS = 3;
  const EVENTO = {
    titulo: 'Clausura de Posgrados SECIM 2027',
    lugar: 'Salón Yaxchilán, Centro de Convenciones Polyforum Chiapas, Tuxtla Gutiérrez, Chiapas',
    detalle: 'Ceremonia de clausura de posgrados de la Universidad SECIM. Lleva tu pase digital con código QR.'
  };
  const utc = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const inicio = utc(EVENT_DATE);
  const fin = utc(EVENT_DATE + EVENT_HOURS * 3600 * 1000);
  $('cal-google').href = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
    action: 'TEMPLATE', text: EVENTO.titulo, dates: inicio + '/' + fin, details: EVENTO.detalle, location: EVENTO.lugar
  }).toString();
  const icsEsc = (s) => s.replace(/[\\;,]/g, (c) => '\\' + c);
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Universidad SECIM//Clausura 2027//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', 'UID:clausura-posgrados-2027@secim', 'DTSTAMP:' + utc(Date.now()),
    'DTSTART:' + inicio, 'DTEND:' + fin,
    'SUMMARY:' + icsEsc(EVENTO.titulo), 'LOCATION:' + icsEsc(EVENTO.lugar), 'DESCRIPTION:' + icsEsc(EVENTO.detalle),
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(EVENTO.titulo), 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n');
  $('cal-ics').href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);

  const calToggle = $('cal-toggle');
  const calMenu = $('cal-menu');
  const setCal = (open) => { calMenu.hidden = !open; calToggle.setAttribute('aria-expanded', String(open)); };
  calToggle.addEventListener('click', () => setCal(calMenu.hidden));
  calMenu.addEventListener('click', (e) => { if (e.target.closest('a')) setCal(false); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.cal')) setCal(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !calMenu.hidden) { setCal(false); calToggle.focus(); } });

  // ---------- Quédate un día más: ficha desplegable por lugar ----------
  const panels = [...document.querySelectorAll('.pnl[data-place]')];
  const detailOf = (p) => document.getElementById(p.querySelector('.pnl__btn').getAttribute('aria-controls'));
  // En celular (columna) cada ficha va justo después de su panel; en escritorio va debajo de la fila.
  panels.forEach((p, i) => {
    p.style.setProperty('--o', String(i * 2));
    detailOf(p).style.setProperty('--o', String(i * 2 + 1));
  });
  function openPlace(target) {
    panels.forEach((p) => {
      const open = p === target;
      p.classList.toggle('is-open', open);
      p.querySelector('.pnl__btn').setAttribute('aria-expanded', String(open));
      detailOf(p).hidden = !open;
    });
    if (target) {
      const det = detailOf(target);
      const r = det.getBoundingClientRect();
      if (r.bottom > window.innerHeight || r.top < 0) det.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
  panels.forEach((p) => {
    const btn = p.querySelector('.pnl__btn');
    btn.addEventListener('click', () => openPlace(p.classList.contains('is-open') ? null : p));
    detailOf(p).querySelector('.place-detail__close').addEventListener('click', () => { openPlace(null); btn.focus(); });
  });

  // ---------- Fotos: cámara desechable de la clausura ----------
  // Local: fotos guardadas en el celular (IndexedDB). Sin base de datos es el álbum de prueba;
  // con base de datos sirve de cola: si falla la señal, la foto espera aquí y se sube después.
  const Local = (() => {
    const DB = 'secim-fotos', STORE = 'fotos';
    const open = () => new Promise((ok, fail) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((ok, fail) => {
        const t = db.transaction(STORE, mode);
        const r = fn(t.objectStore(STORE));
        t.oncomplete = () => ok(r && r.result);
        t.onerror = () => fail(t.error);
      });
    };
    return {
      async contar() { return (await tx('readonly', (s) => s.count())) || 0; },
      async todos() { return ((await tx('readonly', (s) => s.getAll())) || []).sort((a, b) => a.fecha - b.fecha); },
      // Devuelve [{ id, url, thumb, nombre, fecha }] en el orden en que se tomaron
      async listar() {
        return (await this.todos()).map((f) => ({
          id: f.id, url: URL.createObjectURL(f.blob), thumb: URL.createObjectURL(f.thumb || f.blob), nombre: f.nombre, fecha: f.fecha
        }));
      },
      // foto = { blob, thumb, nombre, fecha? }
      async subir(foto) {
        const rec = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 8), fecha: Date.now(), ...foto };
        await tx('readwrite', (s) => s.put(rec));
        return rec;
      },
      async borrar(id) { await tx('readwrite', (s) => s.delete(id)); }
    };
  })();

  // Filtro de contenido: revisa cada foto en el celular antes de subirla y bloquea desnudos.
  // Usa NSFWJS (modelo MobileNetV2, ~5 MB la primera vez; luego queda en caché).
  const BLOQUEADA = new Error('foto bloqueada por el filtro');
  const Filtro = (() => {
    const LIB = 'https://cdn.jsdelivr.net/npm/nsfwjs@4.4.0/dist/browser/nsfwjs.min.js';
    const MODELO = 'https://cdn.jsdelivr.net/gh/infinitered/nsfwjs@v4.4.0/models/mobilenet_v2/';
    let cargando = null;
    const script = (src) => new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = src; s.async = true; s.crossOrigin = 'anonymous';
      s.onload = ok; s.onerror = () => { s.remove(); fail(new Error('No se pudo cargar el filtro')); };
      document.head.appendChild(s);
    });
    function cargar() {
      if (!cargando) {
        cargando = (window.nsfwjs ? Promise.resolve() : script(LIB))
          .then(() => window.nsfwjs.load(MODELO, { size: 224 }))
          .catch((e) => { cargando = null; throw e; }); // si falla, se reintenta la próxima vez
      }
      return cargando;
    }
    return {
      cargar,
      // true si la foto parece contenido sexual explícito. fuente: canvas o Blob
      async inapropiada(fuente) {
        const modelo = await cargar();
        const img = fuente instanceof Blob ? await createImageBitmap(fuente) : fuente;
        const p = Object.fromEntries((await modelo.classify(img)).map((x) => [x.className, x.probability]));
        return p.Porn >= 0.5 || p.Hentai >= 0.5 || p.Porn + p.Hentai >= 0.6;
      }
    };
  })();

  // Fotos en Supabase: archivo grande + miniatura en el almacenamiento «fotos» y una fila en la tabla fotos
  const publica = (p) => sb.storage.from('fotos').getPublicUrl(p).data.publicUrl;
  async function subirRemota(foto) {
    // Si no se pudo revisar al tomarla (sin señal para cargar el filtro), se revisa aquí; si falla, se queda en la cola
    if (!foto.revisada && await Filtro.inapropiada(foto.thumb || foto.blob)) throw BLOQUEADA;
    const id = crypto.randomUUID();
    const archivo = id + '.jpg', miniatura = id + '_m.jpg';
    const bucket = sb.storage.from('fotos');
    for (const [path, blob] of [[archivo, foto.blob], [miniatura, foto.thumb || foto.blob]]) {
      const { error } = await bucket.upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) throw error;
    }
    const { error } = await sb.from('fotos').insert({
      autor: (foto.nombre || 'Invitado').slice(0, 40), archivo, miniatura, tomada_en: new Date(foto.fecha || Date.now()).toISOString()
    });
    if (error) throw error;
  }

  // Sube las fotos que se quedaron en el celular por falta de señal
  let vaciando = false;
  async function vaciarCola() {
    if (!sb || vaciando) return;
    vaciando = true;
    try {
      for (const rec of await Local.todos()) {
        try { await subirRemota(rec); await Local.borrar(rec.id); }
        catch (e) { if (e === BLOQUEADA) await Local.borrar(rec.id); else break; }
      }
    } catch (e) { /* sin almacenamiento */ }
    vaciando = false;
  }

  const FotosAPI = sb ? {
    async contar() { return (await rpc('estado_evento')).fotos + await Local.contar().catch(() => 0); },
    async listar() {
      let rows = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from('fotos').select('id,autor,archivo,miniatura,tomada_en').order('tomada_en').range(from, from + 999);
        if (error) throw error;
        rows = rows.concat(data);
        if (data.length < 1000) break;
      }
      return rows.map((r) => ({ id: r.id, url: publica(r.archivo), thumb: publica(r.miniatura), nombre: r.autor, fecha: Date.parse(r.tomada_en) }));
    },
    async subir(foto) {
      foto = { fecha: Date.now(), ...foto };
      try { await subirRemota(foto); } catch (e) { if (e === BLOQUEADA) throw e; await Local.subir(foto); }
    }
  } : Local;

  // El álbum se revela cuando termina la ceremonia (con base de datos, a la hora de ajustes.revelar_en).
  // Para ver cómo se verá antes, abre la página con ?revelar (con base de datos solo muestra fotos ya reveladas).
  let REVEAL_AT = EVENT_DATE + EVENT_HOURS * 3600 * 1000;
  const revelado = () => Date.now() >= REVEAL_AT || new URLSearchParams(location.search).has('revelar');
  const ROLLO = 10; // fotos por invitado, como un rollo de cámara desechable
  const store = {
    get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } }
  };
  let usadas = Number(store.get('secim-rollo-usadas', 0)) || 0;
  const restantes = () => Math.max(0, ROLLO - usadas);

  const camName = $('cam-name');
  camName.value = store.get('secim-fotos-nombre', '');
  camName.addEventListener('input', () => store.set('secim-fotos-nombre', camName.value.trim()));
  const autor = () => camName.value.trim() || 'Invitado';

  // Horario de la cámara. Con base de datos lo manda estado_evento y es el servidor quien lo hace cumplir;
  // aquí solo se avisa. En modo de prueba (sin base de datos) la cámara siempre está abierta.
  let CAM_DESDE = Date.parse('2027-05-16T08:00:00-06:00');
  let CAM_HASTA = Date.parse('2027-05-16T14:00:00-06:00');
  let camLlena = false;
  function camaraCerrada() {
    if (!sb) return '';
    const t = Date.now();
    if (t < CAM_DESDE) return 'antes';
    if (t > CAM_HASTA) return 'despues';
    return camLlena ? 'lleno' : '';
  }
  const CERRADA = { antes: 'Se abre el día del evento', despues: 'La cámara ya cerró', lleno: 'El álbum ya está lleno' };

  function renderRollo() {
    const r = restantes();
    const cerrada = camaraCerrada();
    $('roll-left').textContent = r;
    $('roll-left-art').textContent = r;
    $('cam-left').textContent = r;
    $('cam-taken').textContent = usadas;
    $('cam-shutter').disabled = r === 0 || !!cerrada;
    $('cam-open').disabled = r === 0 || !!cerrada;
    $('cam-open-text').textContent = cerrada ? CERRADA[cerrada]
      : r === 0 ? 'Rollo terminado' : (usadas ? 'Seguir tomando fotos' : 'Abrir cámara');
  }

  // Copia el cuadro a un canvas de máximo 1600 px (al instante) y luego lo convierte a JPEG
  function capturar(source, w, h, mirror, max) {
    const scale = Math.min(1, (max || 1600) / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    const g = c.getContext('2d');
    if (mirror) { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(source, 0, 0, c.width, c.height);
    return c;
  }
  const aJpeg = (c, q) => new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('No se pudo procesar'))), 'image/jpeg', q || 0.85));
  // Miniatura ligera para la cuadrícula del álbum
  const miniatura = (c) => capturar(c, c.width, c.height, false, 480);

  // Descuenta la foto del rollo en cuanto se toma y la guarda en segundo plano
  async function guardar(canvas) {
    usadas++;
    store.set('secim-rollo-usadas', String(usadas));
    renderRollo();
    try {
      const mini = miniatura(canvas);
      // Revisión inmediata; si el filtro no carga (sin señal), la foto se revisa antes de salir de la cola
      let revisada = false;
      try {
        if (await Filtro.inapropiada(mini)) throw BLOQUEADA;
        revisada = true;
      } catch (e) {
        if (e === BLOQUEADA) throw e;
        if (!sb) throw e; // modo de prueba sin cola: no se guarda sin revisar
      }
      await FotosAPI.subir({ blob: await aJpeg(canvas), thumb: await aJpeg(mini, 0.8), nombre: autor(), revisada });
      renderAlbum();
    } catch (err) {
      usadas--;
      store.set('secim-rollo-usadas', String(usadas));
      renderRollo();
      throw err;
    }
  }

  // Cámara en pantalla completa
  const camera = $('camera');
  const video = $('cam-video');
  const camMsg = $('cam-msg');
  let stream = null;
  let facing = 'environment';

  function apagar() { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; }

  async function encender() {
    apagar();
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    video.srcObject = stream;
    video.classList.toggle('is-mirror', facing === 'user');
    await video.play().catch(() => {});
  }

  // Carga el filtro con anticipación, mientras la persona escribe su nombre o abre la cámara
  camName.addEventListener('focus', () => Filtro.cargar().catch(() => {}), { once: true });

  $('cam-open').addEventListener('click', async () => {
    $('cam-status').textContent = '';
    Filtro.cargar().catch(() => {});
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) { $('cam-fallback').click(); return; }
    camMsg.textContent = '';
    camera.showModal();
    try { await encender(); }
    catch (err) {
      camera.close();
      $('cam-status').textContent = 'No pudimos abrir la cámara aquí. Te abrimos la cámara de tu celular.';
      $('cam-fallback').click();
    }
  });

  // Si el navegador no deja usar la cámara en la página, se usa la cámara del celular
  $('cam-fallback').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || restantes() === 0 || camaraCerrada()) return;
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      await guardar(capturar(bmp, bmp.width, bmp.height, false));
      $('cam-status').textContent = '¡Foto guardada! Se verá cuando se revele el álbum.';
    } catch (err) {
      $('cam-status').textContent = err === BLOQUEADA
        ? 'Esa foto no se puede subir al álbum.'
        : 'No pudimos guardar esa foto. Intenta de nuevo.';
    }
  });

  $('cam-shutter').addEventListener('click', async () => {
    if (!stream || !video.videoWidth || restantes() === 0) return;
    const shot = capturar(video, video.videoWidth, video.videoHeight, facing === 'user');
    const flash = $('cam-flash');
    flash.classList.remove('is-on'); void flash.offsetWidth; flash.classList.add('is-on');
    if (navigator.vibrate) navigator.vibrate(30);
    const last = $('cam-last');
    last.classList.remove('is-new'); void last.offsetWidth; last.classList.add('is-new');
    const pending = guardar(shot);
    camMsg.textContent = restantes() === 0 ? '¡Rollo terminado! Gracias por tus fotos.' : '';
    try { await pending; } catch (err) {
      camMsg.textContent = err === BLOQUEADA
        ? 'Esa foto no se puede subir al álbum. No se descontó de tu rollo.'
        : 'No se pudo guardar una foto. Intenta otra vez.';
    }
  });

  $('cam-flip').addEventListener('click', async () => {
    facing = facing === 'environment' ? 'user' : 'environment';
    try { await encender(); } catch (err) { camMsg.textContent = 'Este celular no tiene otra cámara.'; }
  });
  $('cam-close').addEventListener('click', () => { apagar(); camera.close(); });
  camera.addEventListener('close', apagar);

  // Álbum: bloqueado hasta el final del evento, luego cuadrícula con visor
  const viewer = $('viewer');
  let fotos = [];
  let viewIndex = 0;
  const hora = (t) => new Date(t).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });

  function showFoto(i) {
    viewIndex = (i + fotos.length) % fotos.length;
    const f = fotos[viewIndex];
    $('viewer-img').src = f.url;
    $('viewer-img').alt = 'Foto de ' + f.nombre;
    const cap = $('viewer-cap');
    cap.innerHTML = '';
    const who = document.createElement('strong');
    who.textContent = f.nombre;
    cap.append(who, ' · ' + hora(f.fecha) + ' h');
    $('viewer-prev').hidden = $('viewer-next').hidden = fotos.length < 2;
  }

  function tickReveal() {
    const s = Math.max(0, Math.floor((REVEAL_AT - Date.now()) / 1000));
    document.querySelector('[data-rv="d"]').textContent = String(Math.floor(s / 86400));
    document.querySelector('[data-rv="h"]').textContent = pad(Math.floor((s % 86400) / 3600));
    document.querySelector('[data-rv="m"]').textContent = pad(Math.floor((s % 3600) / 60));
    if (s === 0 && !$('album-locked').hidden) renderAlbum();
  }

  async function renderAlbum() {
    const abierto = revelado();
    $('album-locked').hidden = abierto;
    $('album-open').hidden = !abierto;
    if (!abierto) {
      try { $('album-count').textContent = String(await FotosAPI.contar()); } catch (e) { /* sin almacenamiento */ }
      tickReveal();
      return;
    }
    fotos.forEach((f) => { URL.revokeObjectURL(f.url); URL.revokeObjectURL(f.thumb); });
    try { fotos = await FotosAPI.listar(); } catch (e) { fotos = []; }
    const grid = $('album-grid');
    grid.innerHTML = '';
    fotos.forEach((f, i) => {
      const li = document.createElement('li');
      li.className = 'shot';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Ver foto de ' + f.nombre + ', ' + hora(f.fecha) + ' h');
      const img = document.createElement('img');
      img.src = f.thumb || f.url;
      img.alt = '';
      img.loading = 'lazy';
      btn.appendChild(img);
      btn.addEventListener('click', () => { showFoto(i); viewer.showModal(); });
      const who = document.createElement('span');
      who.className = 'shot__who';
      who.textContent = f.nombre;
      li.append(btn, who);
      grid.appendChild(li);
    });
    $('album-total').textContent = String(fotos.length);
    $('album-empty').hidden = fotos.length > 0;
  }

  $('viewer-close').addEventListener('click', () => viewer.close());
  $('viewer-prev').addEventListener('click', () => showFoto(viewIndex - 1));
  $('viewer-next').addEventListener('click', () => showFoto(viewIndex + 1));
  viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });
  viewer.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') showFoto(viewIndex - 1);
    if (e.key === 'ArrowRight') showFoto(viewIndex + 1);
  });

  renderRollo();
  renderAlbum();
  setInterval(() => { tickReveal(); renderRollo(); }, 30000);

  render();
  renderFaq();

  // Con base de datos: cupo real, lugares ocupados y hora de revelado; reintenta fotos pendientes
  if (sb) {
    rpc('estado_evento').then((e) => {
      state.cupo = e.cupo;
      state.ocupados = e.ocupados;
      if (e.revelar_en) REVEAL_AT = Date.parse(e.revelar_en);
      if (e.fotos_desde) CAM_DESDE = Date.parse(e.fotos_desde);
      if (e.fotos_hasta) CAM_HASTA = Date.parse(e.fotos_hasta);
      const t = Date.now();
      camLlena = e.camara_abierta === false && t >= CAM_DESDE && t <= CAM_HASTA;
      renderRollo();
      render();
      renderAlbum();
    }).catch(() => { /* sin conexión: se queda con los valores de ejemplo */ });
    vaciarCola();
    setInterval(vaciarCola, 20000);
    window.addEventListener('online', vaciarCola);
  }
})();

// Clausura de Posgrados SECIM 2027 — page behaviour
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const EVENT_DATE = new Date('2027-05-16T10:00:00-06:00').getTime();
  const CAPACITY = 200;
  const ALREADY_TAKEN = 128; // example data
  const MAX_COMPANIONS = 3; // 3 acompañantes + el egresado

  // Example graduates (replace with a real lookup)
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

  const state = { query: '', companions: 2, confirmed: false, faq: 0 };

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
  const findPerson = (q) => q.length >= 3
    ? PEOPLE.find((p) => p.mat.toLowerCase().includes(q) || p.name.toLowerCase().includes(q))
    : null;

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

  const activeGuests = () => guests.slice(0, state.companions);

  // Registro listo para la lista de acceso (Lealit). Conecta aquí el envío a su API.
  function guardarRegistro(person) {
    const registro = {
      matricula: person.mat,
      egresado: person.name,
      programa: person.prog,
      lugarAccesible: $('me-access').checked,
      acompanantes: activeGuests().map((g) => ({ nombre: g.name.value.trim(), lugarAccesible: g.access.checked })),
      confirmadoEn: new Date().toISOString()
    };
    try { localStorage.setItem('secim-rsvp-' + person.mat, JSON.stringify(registro)); } catch (e) { /* sin almacenamiento */ }
    document.dispatchEvent(new CustomEvent('rsvp:confirmado', { detail: registro }));
    return registro;
  }

  let lastQrKey = '';
  function render() {
    const q = state.query.trim().toLowerCase();
    const person = findPerson(q);

    $('found').hidden = !person;
    $('not-found').hidden = !(q.length >= 3 && !person);
    if (person) {
      $('found-initials').textContent = person.name.split(' ').slice(0, 2).map((w) => w[0]).join('');
      $('found-name').textContent = person.name;
      $('found-prog').textContent = person.prog;
      $('found-mat').textContent = person.mat;
    }

    $('companions').textContent = state.companions;
    $('less').disabled = state.companions <= 0;
    $('more').disabled = state.companions >= MAX_COMPANIONS;

    const taken = ALREADY_TAKEN + (state.confirmed ? 1 + state.companions : 0);
    $('seats-left').textContent = CAPACITY - taken;
    $('seats-fill').style.width = Math.round((taken / CAPACITY) * 100) + '%';

    $('confirm').textContent = state.confirmed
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
    const anyAccess = $('me-access').checked || activeGuests().some((g) => g.access.checked);
    $('pass-access').hidden = !anyAccess;
    if (!activeGuests().some((g) => !g.name.value.trim())) $('guests-error').hidden = true;

    const key = person ? person.mat : 'SECIM2027';
    if (key !== lastQrKey) { drawQr(key); lastQrKey = key; }
  }

  $('busca').addEventListener('input', (e) => { state.query = e.target.value; state.confirmed = false; render(); });
  $('less').addEventListener('click', () => { state.companions = Math.max(0, state.companions - 1); state.confirmed = false; render(); });
  $('more').addEventListener('click', () => {
    state.companions = Math.min(MAX_COMPANIONS, state.companions + 1);
    state.confirmed = false;
    render();
    guests[state.companions - 1].name.focus();
  });
  $('rsvp-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const person = findPerson(state.query.trim().toLowerCase());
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
    guardarRegistro(person);
    state.confirmed = true;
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

  render();
  renderFaq();
})();

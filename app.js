// Clausura de Posgrados SECIM 2027: confirmación, pase y navegación. Los datos del evento están en config.js.
(function () {
  'use strict';

  const C = window.SECIM;
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, en) => [...(en || document).querySelectorAll(sel)];
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const INICIO = Date.parse(C.inicio);
  const MAX_COMPANIONS = 3; // 3 acompañantes + el egresado

  const store = {
    get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } },
    del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* sin almacenamiento */ } }
  };

  // ---------- Base de datos (Supabase) ----------
  const sb = !C.prueba && C.supabaseUrl && C.supabaseKey && window.supabase
    ? window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: false } })
    : null;
  const rpc = async (fn, args) => {
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) throw error;
    return data;
  };
  // Lo usa camara.js
  window.SECIM_BASE = { sb, rpc, store, INICIO };

  // Egresados de ejemplo para el modo de prueba (con base de datos se usa la tabla egresados).
  // Karla ya está registrada desde otro equipo, para ver ese caso.
  const EJEMPLOS = [
    { mat: 'RENAPS-0142', name: 'Ana Gómez Ruiz', ape: 'Gómez', prog: 'Maestría en Administración de los Servicios de Enfermería' },
    { mat: 'RENAPS-0217', name: 'Luis Pérez Morales', ape: 'Pérez', prog: 'Doctorado en Alta Dirección de los Servicios de Enfermería' },
    { mat: 'RENAPS-0309', name: 'Karla Díaz Torres', ape: 'Díaz', prog: 'Especialidad en Fisiopatología del Pie Diabético', personas: 3 }
  ];

  // ---------- Datos que se llenan en config.js ----------
  const poner = (dato, t) => $$('[data-dato="' + dato + '"]').forEach((el) => { el.textContent = t; });
  ['horaRegistro', 'horaInicio'].forEach((h) => {
    poner(h, C[h]);
    $$('[data-si="' + h + '"]').forEach((el) => { el.hidden = !C[h]; });
  });
  poner('horas', [C.horaRegistro && 'Registro ' + C.horaRegistro, C.horaInicio && 'Inicio ' + C.horaInicio].filter(Boolean).map((h) => h.replace(/ /g, '\u00a0')).join(', ').replace(', Inicio', ', inicio'));
  poner('matricula', C.matriculaEjemplo);
  $('busca').placeholder = C.matriculaEjemplo;

  // Itinerario: horarios, artista invitado, orden del día y negocios de comida
  const crear = (tag, hijos, datos) => { const el = Object.assign(document.createElement(tag), datos); el.append(...[].concat(hijos || [])); return el; };
  $$('[data-horario]').forEach((el) => { el.textContent = C.horarios[el.dataset.horario] || (el.dataset.horario === '0' ? C.horaRegistro : ''); });
  $('horario-nota').hidden = C.horarios.some(Boolean);
  if (C.artista.nombre) {
    $('artista').replaceChildren(crear('p', crear('strong', C.artista.nombre)), crear('p', C.artista.texto));
    if (C.artista.foto) $('artista').closest('.escena__faldon').before(crear('img', [], { className: 'escena__foto', src: C.artista.foto, alt: C.artista.nombre, loading: 'lazy' }));
  }
  if (C.ordenDelDia.length) $('orden').replaceChildren(...C.ordenDelDia.map((x) => crear('li', x)));
  if (C.comida.length) $('comida').replaceChildren(...C.comida.map((x) => crear('li', [crear('strong', x.nombre), x.que ? ': ' + x.que : ''])));

  // Sede: ubicación exacta
  if (C.sedeMapa) {
    $('sede-mapa').src = 'https://www.google.com/maps?q=' + encodeURIComponent(C.sedeMapa) + '&z=17&output=embed';
    $('sede-ruta').dataset.destino = C.sedeMapa;
  }

  // Portada del área de diseño: sustituye a la provisional
  if (C.portada.fondo) {
    const foto = crear('picture', [
      ...(C.portada.fondoCelular ? [crear('source', [], { media: '(max-width: 640px), (max-width: 1080px) and (orientation: portrait)', srcset: C.portada.fondoCelular })] : []),
      crear('img', [], { src: C.portada.fondo, alt: '', className: 'portada__diseno' })
    ]);
    $('escena').replaceChildren(foto, crear('div', [], { className: 'portada__velo' }));
    $('birretes').style.display = 'none';
  }
  if (C.portada.garra === 'ninguna') $('portada-garra').hidden = true;
  else if (C.portada.garra) $('portada-garra').replaceChildren(crear('img', [], { src: C.portada.garra, alt: '' }));

  // Fecha límite (AAAA-MM-DD): el registro se cierra al terminar ese día
  let limite = C.fechaLimite;
  const fechaTexto = (f) => new Date(f + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const cerrado = () => (Date.now() > INICIO + C.duracionHoras * 3600000 ? 'evento'
    : limite && Date.now() > Date.parse(limite + 'T23:59:59-06:00') ? 'limite' : '');
  function ponerLimite() {
    if (!limite) return;
    poner('limite', cerrado() ? '' : ' Tienes hasta el ' + fechaTexto(limite) + '.');
    $('faq-limite').textContent = (cerrado() ? 'El registro cerró el ' : 'Hasta el ') + fechaTexto(limite) + '. Si se te pasó la fecha, contacta a SECIM.';
  }
  ponerLimite();

  // Enlaces de ayuda: abren WhatsApp con la pregunta ya escrita. Sin número, llaman por teléfono.
  function ponerWhatsapp(p) {
    if (!C.whatsapp) return;
    $$('[data-ws]').forEach((a) => {
      const quien = p ? 'Hola, soy ' + p.name + ', matrícula ' + p.mat + '. ' : 'Hola, escribo por la clausura de posgrados. ';
      const duda = a.dataset.ws;
      a.href = 'https://wa.me/' + C.whatsapp + '?text=' + encodeURIComponent(quien + duda.charAt(0).toUpperCase() + duda.slice(1));
      a.target = '_blank';
      a.rel = 'noopener';
    });
  }
  ponerWhatsapp(null);
  if (C.redes && C.redes.enlace) $$('[data-dato="redes"]').forEach((a) => { a.href = C.redes.enlace; a.textContent = C.redes.texto; a.hidden = false; });

  // La cámara es un complemento: se enciende en config.js. En la computadora se puede ver con ?camara o ?revelar.
  const params = new URLSearchParams(location.search);
  if (C.camara || (C.local && (params.has('camara') || params.has('revelar')))) $$('[data-camara]').forEach((el) => { el.hidden = false; });

  // ---------- Contador de fichas que giran ----------
  const reloj = $('reloj');
  const fichas = {};
  const HOJAS = ['sup', 'inf', 'cae', 'llega'];
  reloj.querySelectorAll('.reloj__grupo').forEach((g) => {
    const caja = g.querySelector('.reloj__fichas');
    fichas[g.dataset.u] = Array.from({ length: +caja.dataset.n }, () => {
      const f = document.createElement('span');
      f.className = 'ficha';
      HOJAS.forEach((h) => { const b = document.createElement('b'); b.className = h; b.textContent = '0'; f.append(b); });
      caja.append(f);
      return f;
    });
  });
  function girar(f, n) {
    const [arriba, abajo, cae, llega] = f.children;
    if (f.dataset.n === n) return;
    const antes = f.dataset.n || '0';
    f.dataset.n = n;
    arriba.textContent = llega.textContent = n;
    abajo.textContent = cae.textContent = antes;
    if (quieto) { abajo.textContent = n; return; }
    f.classList.remove('gira');
    void f.offsetWidth; // reinicia la animación
    f.classList.add('gira');
  }
  reloj.addEventListener('animationend', (e) => {
    if (!e.target.classList.contains('llega')) return;
    const f = e.target.parentElement;
    f.children[1].textContent = f.dataset.n;
    f.classList.remove('gira');
  });
  const diaLocal = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
  let minutoLeido = -1, latido = 0;
  function contar() {
    const falta = Math.max(0, INICIO - Date.now());
    if (!falta) {
      clearInterval(latido);
      $('faltan').querySelector('dt').textContent = diaLocal(INICIO) === diaLocal(Date.now()) ? 'La ceremonia' : 'Generación 2027';
      reloj.className = 'reloj reloj--llego';
      reloj.textContent = diaLocal(INICIO) === diaLocal(Date.now()) ? '¡Es hoy!' : 'Gracias por venir';
      reloj.removeAttribute('role');
      return;
    }
    const s = Math.floor(falta / 1000);
    const v = { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
    Object.entries(fichas).forEach(([u, fs]) => {
      const t = String(v[u]).padStart(fs.length, '0');
      fs.forEach((f, i) => girar(f, t[i]));
    });
    if (v.m !== minutoLeido) {
      minutoLeido = v.m;
      reloj.setAttribute('aria-label', 'Faltan ' + v.d + ' días, ' + v.h + ' horas y ' + v.m + ' minutos');
    }
  }
  latido = setInterval(contar, 1000);
  setTimeout(contar, quieto ? 0 : 900); // las fichas arrancan en cero y giran hasta la cuenta

  // ---------- Barra, menú y barra de abajo ----------
  const barra = $('barra'), nav = $('nav'), menu = $('menu'), abajo = $('abajo'), portada = $('inicio');
  const ponerMenu = (abierto) => {
    menu.setAttribute('aria-expanded', String(abierto));
    nav.classList.toggle('es-abierto', abierto);
    barra.classList.toggle('menu-abierto', abierto);
  };
  menu.addEventListener('click', () => ponerMenu(menu.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) ponerMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('es-abierto')) { ponerMenu(false); menu.focus(); } });

  let enConfirmar = false;
  new IntersectionObserver(([e]) => { enConfirmar = e.isIntersecting; alMover(); }, { rootMargin: '-10% 0px -10%' }).observe($('confirmar'));

  let pendiente = false;
  function alMover() {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => {
      pendiente = false;
      const y = scrollY, alto = portada.offsetHeight;
      barra.classList.toggle('es-solida', y > alto - 120);
      const verAbajo = y > alto * 0.7 && !enConfirmar;
      abajo.classList.toggle('se-ve', verAbajo);
      abajo.inert = !verAbajo;
      if (!quieto && y < alto) portada.style.setProperty('--s', (y / alto).toFixed(3));
    });
  }
  addEventListener('scroll', alMover, { passive: true });
  addEventListener('resize', alMover);
  alMover();

  // ---------- Confirmación ----------
  const state = {
    paso: 1, person: null, searched: false, companions: 0, confirmed: false, saving: false, pase: '', // clave del pase (la entrega la base al registrarse)
    ajeno: false, // ya estaba registrado desde otro equipo: aquí solo se sabe cuántos son
    cupo: 0, ocupados: 0 // lugares ocupados por los demás; cupo 0 = todavía no se sabe
  };
  if (C.prueba) {
    Object.assign(state, { cupo: 400, ocupados: 128 });
    $('prueba').hidden = false;
    const ayuda = $('busca-prueba');
    ayuda.hidden = false;
    ayuda.textContent = 'Prueba con ';
    EJEMPLOS.forEach((p, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = p.name.split(' ')[0];
      b.addEventListener('click', () => { $('busca').value = p.mat; $('apellido').value = p.ape; buscar(true); });
      ayuda.append(i ? (i === EJEMPLOS.length - 1 ? ' o ' : ', ') : '', b);
    });
    ayuda.append(', que ya está registrada.');
    $('borrar-pruebas').addEventListener('click', () => {
      EJEMPLOS.forEach((p) => store.del('secim-rsvp-' + p.mat));
      store.del('secim-mi-pase');
      location.reload();
    });
  }

  // La matrícula se compara sin guiones, espacios ni mayúsculas
  const limpia = (m) => m.toUpperCase().replace(/[^A-Z0-9]/g, '');
  // El apellido, sin acentos ni mayúsculas. También se acepta si escriben los dos apellidos. (La base hace lo mismo)
  const llano = (a) => a.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  const esSuApellido = (suyo, escrito) => (llano(escrito) + ' ').startsWith(llano(suyo) + ' ');
  const leerRegistro = (mat) => { try { return JSON.parse(store.get('secim-rsvp-' + mat, 'null')); } catch (e) { return null; } };

  let searchSeq = 0, searchTimer = 0;
  // avisar: la persona pidió buscar (Enter); si solo está escribiendo, el «no encontramos» espera a que termine
  async function buscar(avisar) {
    const q = $('busca').value.trim(), apellido = $('apellido').value.trim();
    const seq = ++searchSeq;
    let person = null, fallo = false;
    if (sb) {
      try {
        const r = (await rpc('buscar_egresado', { q, p_apellido: apellido }))[0];
        person = r ? { mat: r.matricula, name: r.nombre, prog: r.programa, ape: apellido, personas: r.personas || 0 } : null;
      } catch (e) { fallo = true; }
    } else if (C.prueba) {
      const e = EJEMPLOS.find((p) => limpia(p.mat) === limpia(q) && esSuApellido(p.ape, apellido));
      const r = e && leerRegistro(e.mat);
      person = e ? { ...e, personas: r ? 1 + r.acompanantes.length : e.personas || 0 } : null;
    } else fallo = true;
    if (seq !== searchSeq) return; // llegó una búsqueda más reciente
    state.person = person;
    state.searched = !!avisar;
    $('not-found').textContent = fallo
      ? 'No pudimos conectar para buscarte. Revisa tu conexión e inténtalo de nuevo.'
      : 'No encontramos esa matrícula con ese apellido. Revisa que la matrícula esté completa y que sea tu primer apellido. Si sigue sin aparecer, llama a SECIM al 961 272 5497.';
    render();
    if (person && person.personas) avisarYaRegistrado();
  }

  // Una matrícula se registra una sola vez: si ya tiene pase, se avisa y se muestra
  const ya = $('ya');
  const lugaresTexto = (n) => (n === 1 ? '1 lugar' : n + ' lugares');
  function avisarYaRegistrado() {
    const p = state.person;
    $('ya-titulo').textContent = '¡Ya tienes tu pase, ' + p.name.split(' ')[0] + '!';
    $('ya-texto').textContent = 'Esta matrícula ya está registrada con ' + lugaresTexto(p.personas) + ', así que no hace falta registrarla otra vez. Si necesitas cambiar algo, pídelo directamente a SECIM.';
    ponerWhatsapp(p);
    if (!ya.open) ya.showModal();
  }
  $('ya-cerrar').addEventListener('click', () => ya.close());
  ya.addEventListener('click', (e) => { if (e.target === ya) ya.close(); });
  $('ya-pase').addEventListener('click', () => { ya.close(); verPase(); });
  function verPase() {
    const r = leerRegistro(state.person.mat);
    if (!r || 1 + r.acompanantes.length !== state.person.personas) {
      // Se registró en otro equipo: los nombres de sus acompañantes no se muestran a quien solo sabe la matrícula y el apellido
      vaciar();
      state.companions = Math.min(MAX_COMPANIONS, state.person.personas - 1);
      state.ajeno = true;
    } else { cargar(r); store.set('secim-mi-pase', r.matricula); }
    state.confirmed = true;
    irA(4);
  }

  // Un bloque por acompañante: nombre y si prefiere un lugar accesible
  const guests = [];
  for (let n = 1; n <= MAX_COMPANIONS; n++) {
    const box = document.createElement('div');
    box.className = 'invitado';
    box.innerHTML =
      '<label class="etiqueta" for="guest-name-' + n + '">Nombre completo del acompañante ' + n + '</label>' +
      '<input class="campo" id="guest-name-' + n + '" type="text" autocomplete="off" autocapitalize="words" maxlength="80">' +
      '<label class="switch"><input type="checkbox"><img class="signo" src="assets/accesible.svg" alt="" width="46" height="46"><span>Prefiere un lugar accesible</span><span class="switch__ui" aria-hidden="true"></span></label>';
    $('guest-list').append(box);
    const name = box.querySelector('.campo');
    const access = box.querySelector('[type="checkbox"]');
    name.addEventListener('input', () => { name.removeAttribute('aria-invalid'); render(); });
    access.addEventListener('change', render);
    guests.push({ box, name, access });
  }

  const activeGuests = () => guests.slice(0, state.companions);
  // Símbolo de accesibilidad que acompaña al nombre de quien pidió ese lugar
  const signo = (alt) => {
    const i = document.createElement('img');
    i.className = 'signo';
    i.src = 'assets/accesible.svg';
    i.alt = alt || '';
    return i;
  };
  const anyAccess = () => $('me-access').checked || activeGuests().some((g) => g.access.checked);
  // Casillas de consentimiento que aplican y si están marcadas
  const consentimientos = () => [
    anyAccess() && $('consent-access'),
    state.companions > 0 && $('consent-guests')
  ].filter(Boolean);
  const consentOk = () => consentimientos().every((c) => c.checked);

  function vaciar() {
    guests.forEach((g) => { g.name.value = ''; g.access.checked = false; g.name.removeAttribute('aria-invalid'); });
    ['me-access', 'consent-access', 'consent-guests'].forEach((id) => { $(id).checked = false; });
    Object.assign(state, { companions: 0, ajeno: false, pase: '' });
  }
  function cargar(r) {
    vaciar();
    state.companions = Math.min(MAX_COMPANIONS, r.acompanantes.length);
    state.pase = r.pase || '';
    $('me-access').checked = !!r.lugarAccesible;
    r.acompanantes.slice(0, MAX_COMPANIONS).forEach((a, i) => { guests[i].name.value = a.nombre; guests[i].access.checked = !!a.lugarAccesible; });
  }

  // Guarda la confirmación en la base de datos (tabla confirmaciones). De ahí la toma Lealit para la entrada.
  async function guardarRegistro(person) {
    const registro = {
      matricula: person.mat,
      apellido: person.ape,
      egresado: person.name,
      programa: person.prog,
      lugarAccesible: $('me-access').checked,
      acompanantes: activeGuests().map((g) => ({ nombre: g.name.value.trim(), lugarAccesible: g.access.checked })),
      confirmadoEn: new Date().toISOString()
    };
    if (sb) {
      const res = await rpc('confirmar_asistencia', {
        p_matricula: registro.matricula,
        p_apellido: registro.apellido,
        p_lugar_accesible: registro.lugarAccesible,
        p_acompanantes: registro.acompanantes.map((a) => ({ nombre: a.nombre, lugar_accesible: a.lugarAccesible })),
        p_consentimiento: consentOk()
      });
      state.cupo = res.cupo;
      state.ocupados = res.ocupados - res.personas;
      registro.pase = res.pase || '';
    } else if (!C.prueba) throw new Error('sin_conexion');
    store.set('secim-rsvp-' + person.mat, JSON.stringify(registro));
    store.set('secim-mi-pase', person.mat);
    document.dispatchEvent(new CustomEvent('rsvp:confirmado', { detail: registro }));
    return registro;
  }

  // ---------- Código QR ----------
  // Con Lealit lleva el enlace del pase; sin Lealit, la matrícula para buscarla en la lista de acceso.
  const enlacePase = () => (C.lealitPase && state.pase ? C.lealitPase + state.pase : '');
  // Se registró en otro equipo: la clave de su pase solo está allá. En la entrada lo buscan por su nombre.
  const sinCodigo = () => !!C.lealitPase && state.confirmed && !state.pase;
  function matrizQr() {
    const q = window.qrcode(0, 'M');
    q.addData(enlacePase() || 'SECIM2027 ' + state.person.mat);
    q.make();
    return q;
  }
  function dibujarQr() {
    const caja = $('qr');
    const listo = state.confirmed && state.person && window.qrcode && !sinCodigo();
    caja.classList.toggle('tiene-codigo', !!listo);
    if (!listo) { caja.innerHTML = '<svg aria-hidden="true"><use href="#huella"/></svg>'; return; }
    const q = matrizQr(), n = q.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + x + ' ' + y + 'h1v1h-1z';
    caja.innerHTML = '<svg viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" role="img" aria-label="Código QR de acceso"><path d="' + d + '"/></svg>';
  }

  // ---------- Pantalla ----------
  const texto = (id, t) => { $(id).textContent = t; };
  const conCuantos = () => 'Con ' + (state.companions === 1 ? '1 acompañante' : state.companions + ' acompañantes');
  function render() {
    const p = state.person;
    $$('[data-vista]').forEach((v) => { v.hidden = +v.dataset.vista !== state.paso; });
    $$('#pasos li').forEach((li) => {
      const n = +li.dataset.paso;
      li.classList.toggle('es-hecho', n < state.paso);
      li.classList.toggle('es-actual', n === state.paso);
      if (n === state.paso) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });

    $('found').hidden = !p;
    $('not-found').hidden = !(state.searched && !p);
    const fin = cerrado(), registrado = !!(p && p.personas);
    $('soy-yo').disabled = !p || (!!fin && !registrado);
    texto('soy-yo', registrado ? 'Ver mi pase' : 'Sí, soy yo');
    $('cierre').hidden = !fin;
    if (fin) {
      texto('portada-bajada', fin === 'evento' ? 'La clausura ya se celebró. Gracias por dejar huella con nosotros.' : 'El registro ya cerró. Si confirmaste tu asistencia, aquí puedes ver tu pase.');
      texto('cierre', fin === 'evento' ? 'La clausura ya se celebró. Gracias por dejar huella con nosotros. Si ya te habías registrado, aquí puedes ver tu pase.'
        : 'El registro cerró el ' + fechaTexto(limite) + '. Si ya te habías registrado, aquí puedes ver tu pase. Si no, contacta a SECIM.');
    }
    if (p) {
      texto('found-initials', p.name.split(' ').slice(0, 2).map((w) => w[0]).join(''));
      texto('found-name', p.name);
      texto('found-prog', p.prog);
      texto('found-mat', p.mat);
    }

    $$('[name="cuantos"]').forEach((r) => { r.checked = +r.value === state.companions; });
    guests.forEach((g, i) => { g.box.hidden = i >= state.companions; });
    if (!activeGuests().some((g) => !g.name.value.trim())) $('guests-error').hidden = true;

    $('consent-access-wrap').hidden = !anyAccess();
    $('consent-guests-wrap').hidden = state.companions === 0;
    if (consentOk()) $('consent-error').hidden = true;
    if (p && state.paso === 3) {
      const filas = [[p.name, 'Se gradúa', $('me-access').checked], ...activeGuests().map((g) => [g.name.value.trim(), 'Acompañante', g.access.checked])];
      $('resumen').replaceChildren(...filas.map(([nombre, rol, acc]) => {
        const li = document.createElement('li');
        li.innerHTML = '<svg aria-hidden="true"><use href="#huella"/></svg>';
        const div = document.createElement('div'), sm = document.createElement('small');
        sm.textContent = rol + (acc ? ', con lugar accesible' : '');
        div.append(nombre, sm);
        li.append(div);
        if (acc) li.append(signo());
        return li;
      }));
    }

    const personas = 1 + state.companions;
    $('lugares').hidden = !state.cupo;
    if (state.cupo) {
      const libres = Math.max(0, state.cupo - state.ocupados);
      $('seats-fill').style.width = Math.min(100, Math.round((state.ocupados + personas) / state.cupo * 100)) + '%';
      texto('seats-note', 'Quedan ' + libres + ' de ' + state.cupo + ' lugares en el salón' + (C.prueba ? ' (cifra de ejemplo).' : '.'));
    }
    $('confirm').disabled = state.saving;
    texto('confirm', state.saving ? 'Generando tu pase…' : 'Generar mi pase');

    if (p && state.paso === 4) {
      texto('listo-titulo', fin === 'evento' ? '¡Gracias por venir, ' + p.name.split(' ')[0] + '!' : '¡Listo, ' + p.name.split(' ')[0] + '! Dejaste huella');
      texto('listo-texto', fin === 'evento' ? 'Este fue tu pase para la Clausura de Posgrados 2027.'
        : (personas === 1 ? 'Tu pase es para 1 persona.' : 'Tu pase es para ' + personas + ' personas.')
          + (sinCodigo() ? ' Tu código QR está en el celular o la computadora donde te registraste. Si ya no lo tienes, en la entrada te buscamos por tu nombre.' : ' Guárdalo y muéstralo en la entrada.'));
      const url = enlacePase();
      $('wallet').hidden = $('wallet-nota').hidden = !url || fin === 'evento';
      if (url) $('wallet').href = url;
      $('guardar-pase').hidden = sinCodigo();
      $('guardar-pase').classList.toggle('boton--claro', !!url);
      $('guardar-pase').classList.toggle('boton--marino', !url);
    }

    // Pase
    texto('pass-name', p ? p.name : 'Tu nombre aquí');
    if (p && $('me-access').checked) $('pass-name').append(' ', signo('Lugar accesible'));
    texto('pass-prog', p ? p.prog : 'Tu programa de posgrado');
    texto('pass-people', personas);
    const names = activeGuests().filter((g) => g.name.value.trim());
    $('pass-guests').hidden = names.length === 0 && !state.ajeno || state.companions === 0;
    if (state.ajeno) texto('pass-guests', conCuantos());
    else $('pass-guests').replaceChildren('Con ', ...names.flatMap((g, i) => [
      i ? ', ' : '', g.access.checked ? signo('Lugar accesible:') : '', g.name.value.trim()
    ]));
    $('pass-access').hidden = !anyAccess();
    $('pase').classList.toggle('es-listo', state.confirmed);
    $('sello').toggleAttribute('hidden', !state.confirmed);
    const qt = $('qr-texto');
    if (state.confirmed && p) {
      const b = document.createElement('strong');
      b.textContent = p.mat;
      qt.replaceChildren(b, sinCodigo() ? 'En la entrada te buscamos por tu nombre.' : 'Muéstralo en la entrada.');
    } else qt.textContent = 'Tu código QR aparece aquí al generar tu pase.';
    dibujarQr();
    ponerWhatsapp(p && (state.paso > 1 || registrado) ? p : null);
    $$('[data-cta]').forEach((a) => {
      if (!a.dataset.texto) a.dataset.texto = a.textContent;
      a.textContent = state.confirmed ? 'Ver mi pase' : fin ? 'Buscar mi pase' : a.dataset.texto;
      a.setAttribute('href', state.confirmed ? '#pase' : '#confirmar');
    });
  }

  function irA(paso, enfocar) {
    state.paso = paso;
    if (paso < 4) state.confirmed = false;
    render();
    if (enfocar === false) return;
    const h = document.querySelector('[data-vista="' + paso + '"] h3');
    h.focus({ preventScroll: true });
    const r = $('pasos').getBoundingClientRect();
    if (r.top < 70 || r.top > innerHeight * 0.6) scrollTo({ top: scrollY + r.top - 100, behavior: quieto ? 'auto' : 'smooth' });
  }

  const listo = () => limpia($('busca').value).length >= 4 && llano($('apellido').value).length >= 2;
  ['busca', 'apellido'].forEach((id) => $(id).addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchSeq++;
    if (state.person || state.searched) { state.person = null; state.searched = false; render(); }
    if (!listo()) return;
    // Busca al dejar de escribir; si no aparece y ya no escribe más, avisa
    searchTimer = setTimeout(async () => {
      const mia = searchSeq + 1;
      await buscar();
      if (!state.person && searchSeq === mia) searchTimer = setTimeout(() => buscar(true), 1800);
    }, sb ? 450 : 120);
  }));
  let llenando = ''; // matrícula que se está llenando: si regresa al paso 1 no pierde lo que escribió
  const seguir = () => {
    if (state.person.personas) { verPase(); return; }
    if (cerrado()) return;
    if (llenando !== state.person.mat) { vaciar(); llenando = state.person.mat; }
    irA(2);
  };
  $('soy-yo').addEventListener('click', seguir);
  $('cuantos').addEventListener('change', (e) => {
    const antes = state.companions;
    state.companions = +e.target.value;
    render();
    if (state.companions > antes && matchMedia('(hover: hover)').matches && !e.target.matches(':focus-visible')) guests[antes].name.focus();
  });
  $('me-access').addEventListener('change', render);
  ['consent-access', 'consent-guests'].forEach((id) => $(id).addEventListener('change', render));
  $$('[data-ir]').forEach((b) => b.addEventListener('click', () => irA(+b.dataset.ir)));

  function nombresCompletos() {
    const faltan = activeGuests().filter((g) => !g.name.value.trim());
    faltan.forEach((g) => g.name.setAttribute('aria-invalid', 'true'));
    if (faltan.length) { $('guests-error').hidden = false; faltan[0].name.focus(); }
    return !faltan.length;
  }
  $('a-revisar').addEventListener('click', () => { if (nombresCompletos()) irA(3); });

  $('rsvp-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.saving) return;
    // Enter avanza al paso siguiente; solo el último paso guarda
    if (state.paso === 1) {
      clearTimeout(searchTimer);
      if (state.person) seguir(); else if (listo()) buscar(true); else $(limpia($('busca').value).length < 4 ? 'busca' : 'apellido').focus();
      return;
    }
    if (state.paso === 2) { if (nombresCompletos()) irA(3); return; }
    if (state.paso !== 3) return;
    $('rsvp-error').hidden = true;
    const sinMarcar = consentimientos().filter((c) => !c.checked);
    if (sinMarcar.length) { $('consent-error').hidden = false; sinMarcar[0].focus(); return; }
    state.saving = true;
    render();
    let ok = false, repetido = false;
    try {
      const registro = await guardarRegistro(state.person);
      state.pase = registro.pase || '';
      ok = true;
    } catch (err) {
      const msg = String((err && err.message) || '');
      repetido = msg.includes('ya_registrado');
      texto('rsvp-error', msg.includes('sin_cupo')
        ? 'Ya no quedan lugares suficientes para ese número de personas. Prueba con menos acompañantes o contacta a SECIM.'
        : msg.includes('registro_cerrado') ? 'El periodo de registro ya terminó. Contacta directamente a SECIM.'
        : msg.includes('falta_consentimiento')
          ? 'Marca las casillas de consentimiento para continuar.'
          : 'No pudimos generar tu pase. Revisa tu conexión e inténtalo de nuevo.');
      $('rsvp-error').hidden = repetido;
    }
    state.saving = false;
    // Alguien lo registró mientras tanto (por ejemplo, en otro celular)
    if (repetido) { irA(1, false); buscar(true); return; }
    if (!ok) { render(); return; }
    state.person.personas = 1 + state.companions;
    state.confirmed = true;
    irA(4);
    confeti();
  });

  $('otra-persona').addEventListener('click', () => {
    store.del('secim-mi-pase');
    vaciar();
    llenando = '';
    Object.assign(state, { person: null, searched: false, confirmed: false });
    $('rsvp-form').reset();
    irA(1);
    $('busca').focus({ preventScroll: true });
  });

  // Si ya se registró en este celular, se muestra su pase al volver
  (function recuperar() {
    const r = leerRegistro(store.get('secim-mi-pase', ''));
    if (!r || !r.egresado) return;
    state.person = { mat: r.matricula, name: r.egresado, prog: r.programa, ape: r.apellido || '', personas: 1 + r.acompanantes.length };
    $('busca').value = r.matricula;
    $('apellido').value = r.apellido || '';
    cargar(r);
    state.confirmed = true;
    state.paso = 4;
    // SECIM pudo cambiar o reabrir su registro: manda lo que diga la base
    if (sb && r.apellido) rpc('buscar_egresado', { q: r.matricula, p_apellido: r.apellido }).then(([e]) => {
      if (!e || e.personas === undefined || e.personas === state.person.personas || !state.confirmed) return;
      store.del('secim-rsvp-' + r.matricula);
      state.person.personas = e.personas;
      if (e.personas) verPase();
      else { store.del('secim-mi-pase'); vaciar(); state.confirmed = false; state.paso = 1; render(); }
    }).catch(() => { /* sin conexión: se queda el pase guardado */ });
  })();
  render();

  // Cupo real del recinto
  if (sb) rpc('estado_evento').then((e) => { state.cupo = e.cupo; state.ocupados = e.ocupados; if (e.confirmar_hasta) { limite = e.confirmar_hasta; ponerLimite(); } render(); }).catch(() => { /* sin conexión: no se muestra el cupo */ });

  // ---------- Confeti de brocado ----------
  function confeti() {
    if (quieto) return;
    const c = document.createElement('canvas');
    c.className = 'confeti';
    c.width = innerWidth; c.height = innerHeight;
    document.body.append(c);
    const g = c.getContext('2d');
    const huella = new Path2D('M32 29c-9.4 0-17.6 8.2-17.6 16.8 0 6 4.3 9.2 9.2 9.2 3.4 0 5.4-1.7 8.4-1.7s5 1.7 8.4 1.7c4.9 0 9.2-3.2 9.2-9.2C49.6 37.2 41.4 29 32 29z');
    [[10.6, 27.4, 5.6, 8, -24], [23.6, 15.8, 6, 9, -8], [40.4, 15.8, 6, 9, 8], [53.4, 27.4, 5.6, 8, 24]].forEach(([x, y, a, b, r]) => {
      const dedo = new Path2D(); dedo.ellipse(x, y, a, b, r * Math.PI / 180, 0, Math.PI * 2); huella.addPath(dedo);
    });
    const colores = ['#FCBF00', '#E0246E', '#12A594', '#2A30C0', '#F6A000'];
    const piezas = Array.from({ length: 110 }, (_, i) => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * innerWidth * 0.5, y: innerHeight * 0.62,
      vx: (Math.random() - 0.5) * 17, vy: -10 - Math.random() * 15, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.24,
      t: 6 + Math.random() * 8, color: colores[i % colores.length], huella: i % 6 === 0
    }));
    const t0 = performance.now();
    (function cuadro(t) {
      const s = t - t0;
      g.clearRect(0, 0, c.width, c.height);
      g.globalAlpha = Math.max(0, Math.min(1, (3200 - s) / 700));
      piezas.forEach((p) => {
        p.vy += 0.42; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        g.save();
        g.translate(p.x, p.y); g.rotate(p.huella ? p.r * 0.3 : p.r);
        g.fillStyle = p.color;
        if (p.huella) { g.scale(0.5, 0.5); g.translate(-32, -32); g.fill(huella); }
        else { g.rotate(Math.PI / 4); g.fillRect(-p.t / 2, -p.t / 2, p.t, p.t); }
        g.restore();
      });
      if (s < 3200) requestAnimationFrame(cuadro); else c.remove();
    })(t0);
  }

  // ---------- Guardar el pase como imagen ----------
  const cargarImagen = (src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
  async function imagenDelPase() {
    const W = 1080, H = 1800, M = 90;
    const [logo, brocado, serpiente, accesible] = await Promise.all(['assets/logo-secim.png', 'assets/brocado.svg', 'assets/serpiente.png', 'assets/accesible.svg'].map(cargarImagen));
    await Promise.all([document.fonts.load('80px Anton'), document.fonts.load('700 40px Archivo'), document.fonts.load('400 40px Archivo')]);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    // Escribe con saltos de línea y devuelve la altura siguiente; SIGNO dibuja el símbolo de accesibilidad
    const SIGNO = '\u267F';
    const escribir = (t, y, fuente, color, alto) => {
      g.font = fuente; g.fillStyle = color;
      const px = +fuente.match(/(\d+)px/)[1], espacio = g.measureText(' ').width;
      let x = M;
      for (const w of String(t).split(' ')) {
        const ancho = w === SIGNO ? px * 1.06 : g.measureText(w).width;
        if (x > M && x + ancho > W - M) { x = M; y += alto; }
        if (w === SIGNO) g.drawImage(accesible, x, y - px * 0.9, ancho, ancho);
        else g.fillText(w, x, y);
        x += ancho + espacio;
      }
      return y + alto;
    };
    g.fillStyle = '#000054'; g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.13; g.drawImage(serpiente, 700, 420, 470, 791); g.globalAlpha = 1;
    g.drawImage(logo, M, 70, 234, 140);
    g.font = '700 40px Archivo'; g.fillStyle = '#FCBF00'; g.textAlign = 'right';
    g.fillText('Pase de acceso', W - M, 155); g.textAlign = 'left';
    g.fillStyle = '#000038'; g.fillRect(0, 260, W, 108);
    for (let x = -108; x < W; x += 216) g.drawImage(brocado, x, 260, 216, 108);
    let y = escribir('Se gradúa', 450, '400 36px Archivo', '#D3D6F7', 88);
    y = escribir(state.person.name.toUpperCase() + ($('me-access').checked ? ' ' + SIGNO : ''), y + 6, '400 84px Anton', '#FFFFFF', 98);
    y = escribir(state.person.prog, y - 20, '400 36px Archivo', '#D3D6F7', 48) + 24;
    const datos = [['Fecha', '16 may 2027'], C.horaRegistro && ['Llegada', C.horaRegistro], C.horaInicio && ['Inicio', C.horaInicio], ['Salón', 'Yaxchilán'], ['Personas', String(1 + state.companions)]].filter(Boolean);
    const hueco = datos.length > 3 ? 34 : 64, minimo = datos.length > 3 ? 100 : 130;
    let x = M;
    datos.forEach(([a, b]) => {
      g.font = '400 32px Archivo'; g.fillStyle = '#D3D6F7'; g.fillText(a, x, y);
      g.font = '700 42px Archivo'; g.fillStyle = '#FFFFFF'; g.fillText(b, x, y + 50);
      x += Math.max(g.measureText(b).width, minimo) + hueco;
    });
    y += 124;
    const names = activeGuests().filter((a) => a.name.value.trim()).map((a) => (a.access.checked ? SIGNO + ' ' : '') + a.name.value.trim());
    if (state.ajeno && state.companions) escribir(conCuantos(), y, '400 36px Archivo', '#FFFFFF', 48);
    else if (names.length) y = escribir('Con ' + names.join(', '), y, '400 36px Archivo', '#FFFFFF', 48);
    if (anyAccess()) escribir(SIGNO + ' Con lugar accesible', y + 14, '700 36px Archivo', '#FCBF00', 48);
    const base = 1290;
    g.fillStyle = '#FFFFFF'; g.fillRect(0, base, W, H - base);
    g.fillStyle = '#000054';
    for (const bx of [0, W]) { g.beginPath(); g.arc(bx, base, 36, 0, Math.PI * 2); g.fill(); }
    for (let d = 70; d < W - 60; d += 26) { g.beginPath(); g.arc(d, base, 5, 0, Math.PI * 2); g.fillStyle = '#C3C5E2'; g.fill(); }
    const q = matrizQr(), n = q.getModuleCount(), lado = Math.floor(380 / n);
    g.fillStyle = '#000054';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect(M + k * lado, base + 65 + r * lado, lado, lado);
    const tx = M + n * lado + 56;
    g.font = '700 42px Archivo'; g.fillStyle = '#08083F'; g.fillText(state.person.mat, tx, base + 190);
    g.font = '400 34px Archivo'; g.fillStyle = '#45467A';
    ['Muéstralo en la entrada.', 'Centro de Convenciones,', 'Tuxtla Gutiérrez'].forEach((t, i) => g.fillText(t, tx, base + 250 + i * 48));
    if (C.prueba) { g.font = '700 34px Archivo'; g.fillStyle = '#E0246E'; g.fillText('PASE DE PRUEBA', tx, base + 410); }
    return new Promise((ok) => c.toBlob(ok, 'image/png'));
  }
  $('guardar-pase').addEventListener('click', async () => {
    const b = $('guardar-pase');
    b.disabled = true;
    try {
      const blob = await imagenDelPase();
      const nombre = 'pase-clausura-secim-' + state.person.mat + '.png';
      const archivo = new File([blob], nombre, { type: 'image/png' });
      // En el celular abre el menú para guardarlo en Fotos o mandarlo por WhatsApp
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [archivo] })) {
        await navigator.share({ files: [archivo], title: 'Mi pase de la clausura' }).catch(() => {});
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } catch (e) { texto('listo-texto', 'No pudimos crear la imagen. Toma una captura de pantalla de tu pase.'); }
    b.disabled = false;
  });

  // El pase se inclina con el cursor
  if (!quieto && matchMedia('(hover: hover)').matches) {
    const pase = $('pase');
    pase.addEventListener('pointermove', (e) => {
      const r = pase.getBoundingClientRect();
      pase.style.setProperty('--ry', ((e.clientX - r.left) / r.width - 0.5) * 10 + 'deg');
      pase.style.setProperty('--rx', (0.5 - (e.clientY - r.top) / r.height) * 8 + 'deg');
    });
    pase.addEventListener('pointerleave', () => { pase.style.removeProperty('--rx'); pase.style.removeProperty('--ry'); });
  }

  // ---------- «Cómo llegar»: rutas en Google Maps ----------
  // Lugares turísticos: ruta desde Tuxtla Gutiérrez. Sede: ruta desde la ubicación del visitante.
  $$('a[data-destino]').forEach((a) => {
    const params = new URLSearchParams({ api: '1', destination: a.dataset.destino, travelmode: 'driving' });
    if ('desdeTuxtla' in a.dataset) params.set('origin', 'Tuxtla Gutiérrez, Chiapas');
    a.href = 'https://www.google.com/maps/dir/?' + params;
    a.setAttribute('aria-label', 'Cómo llegar a ' + (a.id === 'sede-ruta' ? 'el Centro de Convenciones' : a.dataset.destino) + ' (abre Google Maps)');
  });

  // ---------- Calendario: con hora si ya está confirmada; si no, como evento de todo el día ----------
  const EVENTO = {
    titulo: 'Clausura de Posgrados SECIM 2027',
    lugar: 'Salón Yaxchilán, Centro de Convenciones Polyforum Chiapas, Tuxtla Gutiérrez, Chiapas',
    detalle: 'Ceremonia de clausura de posgrados de la Universidad SECIM. Lleva tu pase con código QR.'
  };
  const utc = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const dia = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }).replace(/-/g, '');
  const [desde, hasta] = C.horaInicio ? [utc(INICIO), utc(INICIO + C.duracionHoras * 3600000)] : [dia(INICIO), dia(INICIO + 86400000)];
  const tipo = C.horaInicio ? '' : ';VALUE=DATE';
  if (C.horaRegistro) EVENTO.detalle += ' Registro y llegada: ' + C.horaRegistro + '.';
  const icsEsc = (s) => s.replace(/[\\;,]/g, (c) => '\\' + c);
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Universidad SECIM//Clausura 2027//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', 'UID:clausura-posgrados-2027@secim', 'DTSTAMP:' + utc(Date.now()),
    'DTSTART' + tipo + ':' + desde, 'DTEND' + tipo + ':' + hasta,
    'SUMMARY:' + icsEsc(EVENTO.titulo), 'LOCATION:' + icsEsc(EVENTO.lugar), 'DESCRIPTION:' + icsEsc(EVENTO.detalle),
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(EVENTO.titulo), 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n');
  $$('[data-cal="ics"]').forEach((a) => { a.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics); });
  $$('[data-cal="google"]').forEach((a) => {
    a.href = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
      action: 'TEMPLATE', text: EVENTO.titulo, dates: desde + '/' + hasta, details: EVENTO.detalle, location: EVENTO.lugar
    });
  });
  const calToggle = $('cal-toggle'), calMenu = $('cal-menu');
  const setCal = (open) => { calMenu.hidden = !open; calToggle.setAttribute('aria-expanded', String(open)); };
  calToggle.addEventListener('click', () => setCal(calMenu.hidden));
  calMenu.addEventListener('click', (e) => { if (e.target.closest('a')) setCal(false); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.cal')) setCal(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !calMenu.hidden) { setCal(false); calToggle.focus(); } });

  // ---------- Cultura: flechas del carril ----------
  const carril = $('carril'), atras = $('cultura-atras'), sigue = $('cultura-sigue');
  const mover = (s) => carril.scrollBy({ left: s * (carril.firstElementChild.offsetWidth + 22), behavior: quieto ? 'auto' : 'smooth' });
  const orillas = () => {
    atras.disabled = carril.scrollLeft < 8;
    sigue.disabled = carril.scrollLeft > carril.scrollWidth - carril.clientWidth - 8;
  };
  atras.addEventListener('click', () => mover(-1));
  sigue.addEventListener('click', () => mover(1));
  carril.addEventListener('scroll', orillas, { passive: true });
  addEventListener('resize', orillas);
  orillas();
})();
